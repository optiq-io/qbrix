import { notFound } from "next/navigation";

export default async function TokensPage() {
  if (process.env.NODE_ENV === "development") {
    const { TokenSheet } = await import("./token-sheet");
    return <TokenSheet />;
  }
  notFound();
}
