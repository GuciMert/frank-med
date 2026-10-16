import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SettingsState {
  // Accessibility settings
  seniorMode: boolean;
  highContrast: boolean;

  // Actions
  setSeniorMode: (enabled: boolean) => void;
  setHighContrast: (enabled: boolean) => void;
  toggleSeniorMode: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      seniorMode: true, // Default ON for elderly users
      highContrast: false,

      setSeniorMode: (enabled) => set({ seniorMode: enabled }),
      setHighContrast: (enabled) => set({ highContrast: enabled }),
      toggleSeniorMode: () => set((state) => ({ seniorMode: !state.seniorMode })),
    }),
    {
      name: 'frankmed-settings',
    }
  )
);
