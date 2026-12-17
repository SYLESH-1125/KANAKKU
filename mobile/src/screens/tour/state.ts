import { create } from 'zustand';

/** The tour opens once, when a new worker finishes signing up, and again when asked for in Profile. */
export const useTour = create(() => ({ open: false }));

export const startTour = () => useTour.setState({ open: true });
export const endTour = () => useTour.setState({ open: false });
