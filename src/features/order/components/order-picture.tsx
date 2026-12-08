import { Plate } from "@/components/primitives";
import { image, type ImageKey } from "@/content/media-manifest";

/**
 * The bottle on the left. Matted like every photograph on the site, at the
 * picture's own proportions — the scent bottles are wide, so they are shown
 * whole rather than cropped to a portrait frame.
 */
export function OrderPicture({
  picture,
  alt,
  caption,
}: {
  readonly picture: ImageKey;
  readonly alt: string;
  readonly caption?: string | undefined;
}) {
  const asset = image(picture);
  return (
    <figure className="desk:sticky desk:top-[calc(var(--nav-h)+32px)] desk:self-start">
      <Plate
        src={picture}
        alt={alt}
        ratio={`${String(asset.width)}/${String(asset.height)}`}
        sizes="(max-width: 860px) 100vw, 50vw"
        priority
      />
      {caption ? (
        <figcaption className="mt-3.5 text-caption tracking-field text-ink/65">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}
