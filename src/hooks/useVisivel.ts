import { useEffect, useRef, useState } from "react";

/** Fica true na primeira vez que o elemento aparece na tela (e continua true). */
export function useVisivel<T extends Element>(margem = "0px 0px -15% 0px") {
  const ref = useRef<T | null>(null);
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || visivel) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisivel(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting)) {
          setVisivel(true);
          obs.disconnect();
        }
      },
      { rootMargin: margem },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [margem, visivel]);
  return { ref, visivel };
}
