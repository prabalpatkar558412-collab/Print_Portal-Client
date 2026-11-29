import { Screen } from "@/components/dashboard/screen";
export default async function Page({ params }: { params: Promise<{ path?: string[] }> }) {
  return <Screen path={(await params).path} />;
}
