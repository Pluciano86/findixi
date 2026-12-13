// Port de rotarEjemplos() (public/js/ejemplosRotativos.js): los ejemplos se escriben solos en el placeholder.
// Se detiene mientras la caja tiene el foco o texto; vuelve a arrancar al salir (600 ms) o al borrar (1.5 s).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { EJEMPLOS_FE } from './strings';

export function useRotatingPlaceholder(original: string, value: string, ejemplos: readonly string[] = EJEMPLOS_FE) {
  const [placeholder, setPlaceholder] = useState(original);
  const [focused, setFocused] = useState(false);
  const lista = useMemo(() => [...ejemplos].sort(() => Math.random() - 0.5), [ejemplos]);

  const pausedRef = useRef(false);
  pausedRef.current = focused || value.trim() !== '';
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const indexRef = useRef(0);
  const reducedRef = useRef(false);
  const runningRef = useRef(false);
  const mountedRef = useRef(true);

  const clear = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const start = useCallback(() => {
    if (!mountedRef.current || runningRef.current || pausedRef.current || !lista.length) return;
    runningRef.current = true;
    clear();
    const esperar = (ms: number, fn: () => void) => {
      timerRef.current = setTimeout(fn, ms);
    };
    const parar = () => {
      runningRef.current = false;
      setPlaceholder(original);
    };
    const siguiente = () => {
      if (pausedRef.current) return parar();
      const texto = lista[indexRef.current++ % lista.length];
      if (reducedRef.current) {
        setPlaceholder(texto);
        return esperar(3500, siguiente);
      }
      let n = 0;
      const escribir = () => {
        if (pausedRef.current) return parar();
        n += 1;
        setPlaceholder(texto.slice(0, n));
        if (n < texto.length) esperar(45 + Math.random() * 40, escribir);
        else esperar(2200, borrar);
      };
      const borrar = () => {
        if (pausedRef.current) return parar();
        n -= 1;
        setPlaceholder(texto.slice(0, n));
        if (n > 0) esperar(22, borrar);
        else esperar(350, siguiente);
      };
      escribir();
    };
    siguiente();
  }, [clear, lista, original]);

  useEffect(() => {
    mountedRef.current = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        reducedRef.current = v;
      })
      .catch(() => {});
    start();
    return () => {
      mountedRef.current = false;
      runningRef.current = false;
      clear();
    };
  }, [clear, start]);

  // Si borran todo el texto (sin foco), arranca otra vez a los 1.5 s.
  useEffect(() => {
    if (value || focused) return undefined;
    const t = setTimeout(start, 1500);
    return () => clearTimeout(t);
  }, [focused, start, value]);

  const onFocus = useCallback(() => {
    clear();
    runningRef.current = false;
    pausedRef.current = true;
    setFocused(true);
    setPlaceholder(original);
  }, [clear, original]);

  const onBlur = useCallback(() => {
    setFocused(false);
    setTimeout(start, 600);
  }, [start]);

  return { placeholder: focused || value ? original : placeholder, onFocus, onBlur };
}
