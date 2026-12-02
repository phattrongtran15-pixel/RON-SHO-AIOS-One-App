export type MotionPreference = 'smooth' | 'minimal' | 'off';

export const RONSHO_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function resolveEffectiveMotion(
  pref: MotionPreference | undefined,
  systemReducedMotion = false,
): MotionPreference {
  if (systemReducedMotion) return 'off';
  if (pref === 'minimal' || pref === 'off' || pref === 'smooth') return pref;
  return 'smooth';
}

export function getPageTransitionConfig(
  pref: MotionPreference | undefined,
  systemReducedMotion = false,
) {
  const mode = resolveEffectiveMotion(pref, systemReducedMotion);
  if (mode === 'off') {
    return {
      initial: { opacity: 1, y: 0, scale: 1 },
      animate: { opacity: 1, y: 0, scale: 1 },
      exit: { opacity: 1, y: 0, scale: 1 },
      transition: { duration: 0 },
    };
  }
  if (mode === 'minimal') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
      transition: { duration: 0.14, ease: RONSHO_EASE },
    };
  }
  return {
    initial: { opacity: 0, y: 8, scale: 0.992 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: -4, scale: 0.996 },
    transition: { duration: 0.2, ease: RONSHO_EASE },
  };
}

export function getModalTransitionConfig(
  pref: MotionPreference | undefined,
  systemReducedMotion = false,
) {
  const mode = resolveEffectiveMotion(pref, systemReducedMotion);
  if (mode === 'off') {
    return {
      initial: { opacity: 1, y: 0, scale: 1 },
      animate: { opacity: 1, y: 0, scale: 1 },
      exit: { opacity: 1, y: 0, scale: 1 },
      transition: { duration: 0 },
    };
  }
  if (mode === 'minimal') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
      transition: { duration: 0.14, ease: RONSHO_EASE },
    };
  }
  return {
    initial: { opacity: 0, y: 10, scale: 0.985 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: 6, scale: 0.99 },
    transition: { duration: 0.19, ease: RONSHO_EASE },
  };
}
