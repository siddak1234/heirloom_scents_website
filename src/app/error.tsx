"use client";

import { useEffect } from "react";
import { ActionRow, MessagePage } from "@/components/layout";
import { Button } from "@/components/primitives";

/**
 * The site-wide error boundary. Try again calls `retry`, which re-fetches the
 * page and re-renders it; `reset` would only re-render what failed.
 */
export default function Error({
  error,
  retry,
}: {
  readonly error: Error & { digest?: string };
  readonly retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <MessagePage
      heading="Something went wrong on our side."
      body="This page didn’t load correctly. Trying again usually fixes it."
    >
      <ActionRow>
        <Button onClick={retry}>Try again</Button>
      </ActionRow>
    </MessagePage>
  );
}
