import Image, { type StaticImageData } from "next/image";
import clsx from "clsx";

type ArchImageProps = {
  src: string | StaticImageData;
  alt: string;
  /** Required so the browser picks the right file size (next/image `sizes`). */
  sizes: string;
  preload?: boolean;
  /** Sizes the arch; give it a height or aspect ratio, e.g. "h-[500px] w-[70%]". */
  className?: string;
  objectPosition?: string;
  /** Adds the offset gold arch outline from the logo, behind the photo. */
  outline?: boolean;
};

/** Photo cut to the logo's arch: round top, softly rounded bottom corners. */
export function ArchImage({ src, alt, sizes, preload = false, className, objectPosition, outline = false }: ArchImageProps) {
  return (
    <div className={clsx("relative", className)}>
      {outline ? (
        <div aria-hidden="true" className="absolute -top-4 -right-4 bottom-6 left-6 rounded-arch border-2 border-accent sm:-top-6 sm:-right-8" />
      ) : null}
      <div className="relative size-full overflow-hidden rounded-arch shadow-[0_30px_60px_rgba(15,49,82,0.18)]">
        <Image src={src} alt={alt} fill sizes={sizes} preload={preload} className="object-cover" style={objectPosition ? { objectPosition } : undefined} />
      </div>
    </div>
  );
}
