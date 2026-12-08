import { Plate } from "@/components/primitives";
import { image, type ImageKey } from "@/content/media-manifest";
import type { ShopifyPhoto } from "../schema";
import { ShopifyPhotoPlate } from "./shopify-photo-plate";

const SIZES = "(max-width: 860px) 100vw, 50vw";

/**
 * The shape of the site's bottle photographs — every scent's is 1024 × 572, or
 * that shape larger. A photo from Shopify is cropped to it, so a new scent
 * sits in the same frame as the rest.
 */
const BOTTLE = image("bottle-berry-cloud");
const BOTTLE_RATIO = `${String(BOTTLE.width)}/${String(BOTTLE.height)}`;

/**
 * The bottle on the left. Matted like every photograph on the site, at the
 * picture's own proportions — the scent bottles are wide, so they are shown
 * whole rather than cropped to a portrait frame. A scent the site has no
 * photograph of shows its photo from Shopify, in the bottles' frame.
 */
export function OrderPicture({
  picture,
  photo,
  alt,
  caption,
}: {
  readonly picture: ImageKey;
  /** Shown instead of `picture` when set. */
  readonly photo?: ShopifyPhoto | null | undefined;
  readonly alt: string;
  readonly caption?: string | undefined;
}) {
  const asset = image(picture);
  return (
    <figure className="desk:sticky desk:top-[calc(var(--nav-h)+32px)] desk:self-start">
      {photo ? (
        <ShopifyPhotoPlate photo={photo} alt={alt} ratio={BOTTLE_RATIO} sizes={SIZES} />
      ) : (
        <Plate
          src={picture}
          alt={alt}
          ratio={`${String(asset.width)}/${String(asset.height)}`}
          sizes={SIZES}
          priority
        />
      )}
      {caption ? (
        <figcaption className="mt-3.5 text-caption tracking-field text-ink/65">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}
