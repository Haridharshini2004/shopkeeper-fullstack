import { useState } from "react"

/**
 * The product picture: the uploaded image when there is one, otherwise a
 * generated gradient with the initial. Falls back to the gradient if the
 * image fails to load.
 */
export function ProductArt({
  hue,
  label,
  imageUrl,
}: {
  hue: number
  label: string
  imageUrl?: string | null
}) {
  const [failed, setFailed] = useState(false)

  if (imageUrl && !failed) {
    return (
      <div className="art art--photo">
        <img
          src={imageUrl}
          alt={label}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      </div>
    )
  }
  return (
    <div
      className="art"
      role="img"
      aria-label={label}
      style={{
        background: `linear-gradient(135deg, hsl(${hue} 70% 82%), hsl(${(hue + 40) % 360} 65% 68%))`,
      }}
    >
      <span>{label.charAt(0)}</span>
    </div>
  )
}
