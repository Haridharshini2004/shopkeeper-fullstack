import { useCallback, useEffect, useRef, useState } from "react"

/** Runs `fn` when `deps` change; ignores results from outdated calls. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [loading, setLoading] = useState(true)
  const run = useRef(0)
  const fnRef = useRef(fn)
  fnRef.current = fn

  const reload = useCallback(() => {
    const id = ++run.current
    setLoading(true)
    fnRef.current().then(
      (value) => {
        if (id !== run.current) return
        setData(value)
        setError(null)
        setLoading(false)
      },
      (err: Error) => {
        if (id !== run.current) return
        setError(err)
        setLoading(false)
      }
    )
  }, [])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, deps)
  return { data, error, loading, reload }
}
