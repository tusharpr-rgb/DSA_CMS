import { ExitCaseView } from "@/components/exit-tracker";

export default async function TrackCasePage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  return <ExitCaseView reference={decodeURIComponent(reference).toUpperCase()} />;
}
