import { ContentAdminPage } from "@/components/admin/content/content-page";

export const metadata = { title: "News" };

export default function Page() {
  return <ContentAdminPage kind="news" />;
}
