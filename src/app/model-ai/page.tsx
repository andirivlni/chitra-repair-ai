import { redirect } from "next/navigation";

export default function ModelAiRedirectPage() {
  redirect("/cv-config?tab=models");
}
