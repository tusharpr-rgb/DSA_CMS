import { ExitPublicForm } from "@/components/exit-public-forms";

export default async function InvitedExitFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ExitPublicForm invitationToken={token} />;
}
