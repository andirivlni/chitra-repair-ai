"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/context/AuthContext";
import {
  formatLocalDateKey,
  formatLocalTimeString,
  getBrowserTzOffsetMinutes,
} from "@/lib/date-utils";
import {
  DEFAULT_CAMERAS,
  DEFAULT_MODELS,
  DEFAULT_SETTINGS,
  DEFAULT_ZONES,
} from "@/lib/mock-data";
import {
  AIModelConfig,
  CameraFeed,
  DetectionBox,
  DetectionEvent,
  WorkshopSettings,
  Zone,
} from "@/types/workshop";

interface WorkshopContextValue {
  isLoading: boolean;
  zones: Zone[];
  setZones: React.Dispatch<React.SetStateAction<Zone[]>>;
  saveZones: (nextZones: Zone[]) => Promise<boolean>;
  zonesSyncStatus: "idle" | "saving" | "saved" | "error";
  cameras: CameraFeed[];
  setCameras: React.Dispatch<React.SetStateAction<CameraFeed[]>>;
  updateCamera: (
    cameraId: string,
    partial: Partial<Omit<CameraFeed, "id">>
  ) => Promise<boolean>;
  detectionsByCamera: Record<string, DetectionBox[]>;
  events: DetectionEvent[];
  addEvent: (event: Omit<DetectionEvent, "id">) => void;
  refreshEvents: () => Promise<void>;
  logDetectionToDb: (payload: {
    cameraId: string;
    zoneId?: string;
    label: string;
    confidence: number;
    trackId?: string;
    durationSec?: number;
  }) => Promise<DetectionEvent | null>;
  recordZoneDuration: (payload: {
    zoneId?: string;
    cameraId?: string;
    date?: string;
    repairingMinutes?: number;
    notRepairingMinutes?: number;
  }) => Promise<boolean>;
  models: AIModelConfig[];
  activeModel: AIModelConfig;
  modelsSyncError: string | null;
  setActiveModelId: (id: string) => Promise<boolean>;
  updateActiveThreshold: (threshold: number) => void;
  addModel: (
    model: Omit<AIModelConfig, "id" | "uploadedAt">
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteModel: (id: string) => Promise<{ ok: boolean; error?: string }>;
  settings: WorkshopSettings;
  settingsSyncStatus: "idle" | "saving" | "saved" | "error";
  updateSettings: (partial: Partial<WorkshopSettings>) => void;
  saveSettings: (
    partial?: Partial<WorkshopSettings>
  ) => Promise<{ ok: boolean; error?: string }>;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  selectedCameraId: string;
  setSelectedCameraId: (id: string) => void;
  isLive: boolean;
  setIsLive: (live: boolean) => void;
  resetDemoData: () => Promise<void>;
}

const WorkshopContext = createContext<WorkshopContextValue | null>(null);

const STORAGE_KEYS = {
  zones: "chitra_repair_zones_v1",
  models: "chitra_repair_models_v1",
  settings: "chitra_repair_settings_v1",
};

export function WorkshopProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [zones, setZones] = useState<Zone[]>(DEFAULT_ZONES);
  const [zonesSyncStatus, setZonesSyncStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const zonesRevisionRef = useRef(0);
  const [cameras, setCameras] = useState<CameraFeed[]>(DEFAULT_CAMERAS);
  const [detectionsByCamera, setDetectionsByCamera] = useState<
    Record<string, DetectionBox[]>
  >({});
  const [events, setEvents] = useState<DetectionEvent[]>([]);
  const [models, setModels] = useState<AIModelConfig[]>(DEFAULT_MODELS);
  const [modelsSyncError, setModelsSyncError] = useState<string | null>(null);
  const [settings, setSettings] = useState<WorkshopSettings>(DEFAULT_SETTINGS);
  const [settingsSyncStatus, setSettingsSyncStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");

  const [selectedDate, setSelectedDate] = useState<string>(() =>
    formatLocalDateKey()
  );
  const [selectedCameraId, setSelectedCameraId] = useState<string>("cctv-01");
  const [isLive, setIsLive] = useState<boolean>(true);

  const thresholdSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const detectionsRef = useRef(detectionsByCamera);
  const zonesRef = useRef(zones);
  const settingsRef = useRef(settings);

  useEffect(() => {
    detectionsRef.current = detectionsByCamera;
  }, [detectionsByCamera]);

  useEffect(() => {
    zonesRef.current = zones;
  }, [zones]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const refreshEvents = useCallback(async () => {
    try {
      const tzOffset = getBrowserTzOffsetMinutes();
      const res = await fetch(`/api/events?limit=30&tzOffset=${tzOffset}`, {
        cache: "no-store",
        credentials: "include",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.ok && Array.isArray(data.events)) {
        setEvents(data.events);
      }
    } catch {
      // Keep current events on transient network error
    }
  }, []);

  // Load authoritative zones, models, cameras, settings, and recent events from Neon PostgreSQL once authenticated
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      Promise.resolve().then(() => setIsLoading(false));
      return;
    }

    let cancelled = false;
    const revAtStart = zonesRevisionRef.current;
    const tzOffset = getBrowserTzOffsetMinutes();

    Promise.resolve().then(() => {
      if (!cancelled) setIsLoading(true);
    });

    const pZones = fetch("/api/zones", {
      cache: "no-store",
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (
          cancelled ||
          !data?.ok ||
          !Array.isArray(data.zones) ||
          data.zones.length === 0
        ) {
          return;
        }
        if (zonesRevisionRef.current === revAtStart) {
          setZones(data.zones);
        }
      })
      .catch(() => {});

    const pModels = fetch("/api/models", {
      cache: "no-store",
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (
          cancelled ||
          !data?.ok ||
          !Array.isArray(data.models) ||
          data.models.length === 0
        ) {
          return;
        }
        setModels(data.models);
      })
      .catch(() => {});

    const pCameras = fetch("/api/cameras", {
      cache: "no-store",
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (
          cancelled ||
          !data?.ok ||
          !Array.isArray(data.cameras) ||
          data.cameras.length === 0
        ) {
          return;
        }
        setCameras(data.cameras);
      })
      .catch(() => {});

    const pSettings = fetch("/api/settings", {
      cache: "no-store",
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.ok || !data.settings) {
          return;
        }
        setSettings((prev) => ({
          ...prev,
          companyName: data.settings.companyName ?? prev.companyName,
          workshopName: data.settings.workshopName ?? prev.workshopName,
          dataMode:
            data.settings.dataMode === "afi_vision"
              ? "afi_vision"
              : "simulation",
        }));
      })
      .catch(() => {});

    const pEvents = fetch(`/api/events?limit=30&tzOffset=${tzOffset}`, {
      cache: "no-store",
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.ok || !Array.isArray(data.events)) {
          return;
        }
        setEvents(data.events);
      })
      .catch(() => {});

    Promise.allSettled([pZones, pModels, pCameras, pSettings, pEvents]).finally(
      () => {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, authLoading]);

  // Poll real DB detection events when Afi Vision Live API mode is active
  useEffect(() => {
    if (!isAuthenticated || !isLive || settings.dataMode !== "afi_vision") {
      return;
    }
    const timer = setInterval(() => {
      refreshEvents();
    }, 5000);
    return () => clearInterval(timer);
  }, [isAuthenticated, isLive, settings.dataMode, refreshEvents]);

  const setZonesTracked: React.Dispatch<React.SetStateAction<Zone[]>> =
    useCallback((updater) => {
      zonesRevisionRef.current += 1;
      setZonesSyncStatus("idle");
      setZones(updater);
    }, []);

  const saveZones = useCallback(async (nextZones: Zone[]): Promise<boolean> => {
    const rev = zonesRevisionRef.current;
    setZonesSyncStatus("saving");
    try {
      const res = await fetch("/api/zones", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ zones: nextZones }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setZonesSyncStatus("error");
        return false;
      }
      if (Array.isArray(data.zones) && zonesRevisionRef.current === rev) {
        setZones(data.zones);
      }
      setZonesSyncStatus("saved");
      return true;
    } catch {
      setZonesSyncStatus("error");
      return false;
    }
  }, []);

  const updateCamera = useCallback(
    async (
      cameraId: string,
      partial: Partial<Omit<CameraFeed, "id">>
    ): Promise<boolean> => {
      try {
        const res = await fetch("/api/cameras", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: cameraId, ...partial }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok || !Array.isArray(data.cameras)) {
          return false;
        }
        setCameras(data.cameras);
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const activeModel = useMemo(
    () => models.find((m) => m.active) ?? models[0],
    [models]
  );

  const setActiveModelId = useCallback(async (id: string): Promise<boolean> => {
    setModelsSyncError(null);
    setModels((prev) => prev.map((m) => ({ ...m, active: m.id === id })));
    try {
      const res = await fetch("/api/models", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, active: true }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setModelsSyncError(
          data?.error ?? "Gagal mengaktifkan model di database."
        );
        return false;
      }
      if (Array.isArray(data.models)) {
        setModels(data.models);
      }
      return true;
    } catch {
      setModelsSyncError("Gagal menghubungi server saat mengaktifkan model.");
      return false;
    }
  }, []);

  const updateActiveThreshold = useCallback(
    (threshold: number) => {
      setModelsSyncError(null);
      const targetId = activeModel?.id;
      setModels((prev) =>
        prev.map((m) =>
          m.active ? { ...m, confidenceThreshold: threshold } : m
        )
      );
      if (!targetId) return;

      if (thresholdSaveTimerRef.current) {
        clearTimeout(thresholdSaveTimerRef.current);
      }
      thresholdSaveTimerRef.current = setTimeout(() => {
        fetch("/api/models", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: targetId,
            confidenceThreshold: threshold,
          }),
        })
          .then((res) => res.json().catch(() => null))
          .then((data) => {
            if (data?.ok && Array.isArray(data.models)) {
              setModels(data.models);
            }
          })
          .catch(() => {});
      }, 300);
    },
    [activeModel?.id]
  );

  const addModel = useCallback(
    async (
      newModel: Omit<AIModelConfig, "id" | "uploadedAt">
    ): Promise<{ ok: boolean; error?: string }> => {
      setModelsSyncError(null);
      try {
        const res = await fetch("/api/models", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(newModel),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          const msg = data?.error ?? "Gagal mendaftarkan model ke database.";
          setModelsSyncError(msg);
          return { ok: false, error: msg };
        }
        if (Array.isArray(data.models)) {
          setModels(data.models);
        }
        return { ok: true };
      } catch {
        const msg = "Gagal menghubungi server saat mendaftarkan model.";
        setModelsSyncError(msg);
        return { ok: false, error: msg };
      }
    },
    []
  );

  const deleteModel = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      setModelsSyncError(null);
      try {
        const res = await fetch(`/api/models?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
          credentials: "include",
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          const msg = data?.error ?? "Gagal menghapus model.";
          setModelsSyncError(msg);
          return { ok: false, error: msg };
        }
        if (Array.isArray(data.models)) {
          setModels(data.models);
        }
        return { ok: true };
      } catch {
        const msg = "Gagal menghubungi server saat menghapus model.";
        setModelsSyncError(msg);
        return { ok: false, error: msg };
      }
    },
    []
  );

  const updateSettings = useCallback((partial: Partial<WorkshopSettings>) => {
    setSettingsSyncStatus("idle");
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const saveSettings = useCallback(
    async (
      partial?: Partial<WorkshopSettings>
    ): Promise<{ ok: boolean; error?: string }> => {
      const next = { ...settingsRef.current, ...partial };
      setSettings(next);
      setSettingsSyncStatus("saving");
      try {
        const res = await fetch("/api/settings", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyName: next.companyName,
            workshopName: next.workshopName,
            dataMode: next.dataMode,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok || !data.settings) {
          setSettingsSyncStatus("error");
          return {
            ok: false,
            error: data?.error ?? "Gagal menyimpan pengaturan ke PostgreSQL.",
          };
        }
        setSettings((prev) => ({
          ...prev,
          companyName: data.settings.companyName ?? prev.companyName,
          workshopName: data.settings.workshopName ?? prev.workshopName,
          dataMode:
            data.settings.dataMode === "afi_vision"
              ? "afi_vision"
              : "simulation",
        }));
        setSettingsSyncStatus("saved");
        return { ok: true };
      } catch {
        setSettingsSyncStatus("error");
        return {
          ok: false,
          error: "Gagal terhubung ke server saat menyimpan pengaturan.",
        };
      }
    },
    []
  );

  const addEvent = useCallback((event: Omit<DetectionEvent, "id">) => {
    setEvents((prev) => [
      {
        ...event,
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      },
      ...prev.slice(0, 29),
    ]);
  }, []);

  const logDetectionToDb = useCallback(
    async (payload: {
      cameraId: string;
      zoneId?: string;
      label: string;
      confidence: number;
      trackId?: string;
      durationSec?: number;
    }): Promise<DetectionEvent | null> => {
      try {
        const tzOffset = getBrowserTzOffsetMinutes();
        const res = await fetch(`/api/events?tzOffset=${tzOffset}`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, tzOffset }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok || !data?.event) {
          return null;
        }
        const created: DetectionEvent = {
          id: data.event.id,
          timestamp: data.event.timestamp,
          timestampIso: data.event.timestampIso,
          date: data.event.date,
          cameraId: data.event.cameraId,
          cameraName: data.event.cameraName,
          zoneId: data.event.zoneId,
          zoneLabel: data.event.zoneLabel,
          zoneColor: data.event.zoneColor,
          label: data.event.label,
          confidence: data.event.confidence,
          trackId: data.event.trackId,
        };
        setEvents((prev) => [created, ...prev.slice(0, 29)]);
        return created;
      } catch {
        return null;
      }
    },
    []
  );

  const recordZoneDuration = useCallback(
    async (payload: {
      zoneId?: string;
      cameraId?: string;
      date?: string;
      repairingMinutes?: number;
      notRepairingMinutes?: number;
    }): Promise<boolean> => {
      try {
        const res = await fetch("/api/reports", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        return res.ok;
      } catch {
        return false;
      }
    },
    []
  );

  // Gentle live simulation tick
  useEffect(() => {
    if (!isLive || settings.dataMode !== "simulation") return;

    const timer = setInterval(() => {
      setDetectionsByCamera((prev) => {
        const next: Record<string, DetectionBox[]> = {};
        for (const [camId, boxes] of Object.entries(prev)) {
          next[camId] = boxes.map((box) => {
            const dx = (Math.random() - 0.5) * 0.6;
            const dy = (Math.random() - 0.5) * 0.5;
            const dConf = (Math.random() - 0.5) * 0.03;
            return {
              ...box,
              x: Math.max(4, Math.min(90, Number((box.x + dx).toFixed(2)))),
              y: Math.max(12, Math.min(82, Number((box.y + dy).toFixed(2)))),
              confidence: Math.max(
                0.55,
                Math.min(0.99, Number((box.confidence + dConf).toFixed(2)))
              ),
            };
          });
        }
        return next;
      });

      if (Math.random() > 0.55) {
        const camBoxes = detectionsRef.current["cctv-01"] ?? [];
        if (camBoxes.length > 0) {
          const picked = camBoxes[Math.floor(Math.random() * camBoxes.length)];
          const matchedZone = zonesRef.current.find(
            (z) => z.id === picked.zoneId
          );
          if (matchedZone) {
            addEvent({
              timestamp: formatLocalTimeString(),
              zoneId: matchedZone.id,
              zoneLabel: `${matchedZone.code} • ${matchedZone.name}`,
              zoneColor: matchedZone.color,
              label: picked.label,
              confidence: picked.confidence,
              trackId: picked.trackId,
            });
          }
        }
      }
    }, 4000);

    return () => clearInterval(timer);
  }, [isLive, settings.dataMode, addEvent]);

  const resetDemoData = useCallback(async () => {
    setZones(DEFAULT_ZONES);
    setCameras(DEFAULT_CAMERAS);
    setDetectionsByCamera({});
    setSettings(DEFAULT_SETTINGS);
    if (typeof window !== "undefined") {
      Object.values(STORAGE_KEYS).forEach((k) =>
        window.localStorage.removeItem(k)
      );
    }
    await saveSettings(DEFAULT_SETTINGS);
  }, [saveSettings]);

  return (
    <WorkshopContext.Provider
      value={{
        isLoading,
        zones,
        setZones: setZonesTracked,
        saveZones,
        zonesSyncStatus,
        cameras,
        setCameras,
        updateCamera,
        detectionsByCamera,
        events,
        addEvent,
        refreshEvents,
        logDetectionToDb,
        recordZoneDuration,
        models,
        activeModel,
        modelsSyncError,
        setActiveModelId,
        updateActiveThreshold,
        addModel,
        deleteModel,
        settings,
        settingsSyncStatus,
        updateSettings,
        saveSettings,
        selectedDate,
        setSelectedDate,
        selectedCameraId,
        setSelectedCameraId,
        isLive,
        setIsLive,
        resetDemoData,
      }}
    >
      {children}
    </WorkshopContext.Provider>
  );
}

export function useWorkshop() {
  const ctx = useContext(WorkshopContext);
  if (!ctx) {
    throw new Error("useWorkshop must be used within WorkshopProvider");
  }
  return ctx;
}
