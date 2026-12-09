import { redirect } from "next/navigation";
import { yourSettingsHome } from "@/components/settings/section";

export default function Page() {
  redirect(yourSettingsHome);
}
