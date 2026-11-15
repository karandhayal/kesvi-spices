// Motion tokens (design.md §3.1). Only transform and opacity are animated.
export const ease = { out: [0.22, 1, 0.36, 1], in: [0.5, 0, 0.75, 0] };
export const dur = { press: 0.12, state: 0.2, move: 0.32, hero: 0.48 };
export const springPress = { type: 'spring', stiffness: 420, damping: 32 };
export const springSettle = { type: 'spring', stiffness: 220, damping: 26 };
