import { useEffect, useState } from "react"

const read = () => window.location.hash.replace(/^#/, "") || "/"

export function useRoute() {
  const [path, setPath] = useState(read)
  useEffect(() => {
    const onChange = () => {
      setPath(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener("hashchange", onChange)
    return () => window.removeEventListener("hashchange", onChange)
  }, [])
  return path
}

export const navigate = (path: string) => {
  window.location.hash = path
}
