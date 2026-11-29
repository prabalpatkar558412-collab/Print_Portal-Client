"use client";
import { Button } from "@/components/ui/button";
import Link from "next/link";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="simple-auth-page">
      <section className="simple-auth-card">
        <h1>Let&apos;s give that another try.</h1>
        <p>
          The workspace could not be loaded. If this continues, check the server configuration or
          contact support.
        </p>
        <Button onClick={reset}>Try again</Button>
        <Button asChild variant="ghost">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </section>
    </div>
  );
}
