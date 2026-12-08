"use client";

import { useEffect } from "react";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { ActionRow, MessagePage } from "@/components/layout";
import { Button } from "@/components/primitives";
import { ORDER_COPY } from "@/content/order";

/**
 * The order page's own error boundary.
 *
 * A tab left open across a deploy still holds the previous version's actions,
 * which the new server no longer recognises. Retrying can't fix that — only a
 * full reload can — so that case gets its own message and a reload button.
 * Anything else retries, which re-fetches the page.
 */
export default function OrderError({
  error,
  retry,
}: {
  readonly error: Error & { digest?: string };
  readonly retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const copy = ORDER_COPY.errorPage;
  const stale = unstable_isUnrecognizedActionError(error);

  return (
    <MessagePage
      heading={stale ? copy.staleHeading : copy.heading}
      body={stale ? copy.staleBody : copy.body}
    >
      <ActionRow>
        {stale ? (
          <Button
            onClick={() => {
              window.location.reload();
            }}
          >
            {copy.reload}
          </Button>
        ) : (
          <Button onClick={retry}>{copy.retry}</Button>
        )}
      </ActionRow>
    </MessagePage>
  );
}
