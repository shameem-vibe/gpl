import { ContentAdminPage } from "@/components/admin/content/content-page";

export const metadata = { title: "Live streams" };

export default function Page() {
  return <ContentAdminPage kind="streams" />;
}
