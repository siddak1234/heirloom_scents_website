"use client";

import Image from "next/image";
import { PlateFrame } from "@/components/primitives";
import { shopifyImageLoader } from "../lib/shopify-image";
import type { ShopifyPhoto } from "../schema";

/**
 * A photo from Shopify, matted like the site's own photographs and cropped to
 * `ratio`. A client component because next/image takes its loader as a
 * function, and a function can't be passed from the server.
 */
export function ShopifyPhotoPlate({
  photo,
  alt,
  ratio,
  sizes,
}: {
  readonly photo: ShopifyPhoto;
  readonly alt: string;
  /** CSS aspect-ratio, e.g. "1024/572". */
  readonly ratio: string;
  readonly sizes: string;
}) {
  return (
    <PlateFrame ratio={ratio}>
      <Image
        loader={shopifyImageLoader}
        src={photo.url}
        alt={alt}
        width={photo.width}
        height={photo.height}
        sizes={sizes}
        preload
        className="h-full w-full object-cover"
      />
    </PlateFrame>
  );
}
