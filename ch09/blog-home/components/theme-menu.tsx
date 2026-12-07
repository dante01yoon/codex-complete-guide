"use client";

import { ChevronDown, Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { themeKey, themeQuery } from "@/lib/theme";

const modes = {
  system: { label: "시스템", icon: Monitor },
  light: { label: "라이트", icon: Sun },
  dark: { label: "다크", icon: Moon },
};

type Mode = keyof typeof modes;
let sessionMode: Mode | undefined;

function getMode(): Mode {
  if (sessionMode) return sessionMode;
  try {
    const stored = localStorage.getItem(themeKey);
    if (stored === "light" || stored === "dark") return stored;
  } catch {}
  return "system";
}

function applyMode() {
  const mode = getMode();
  const dark = mode === "dark" || (mode === "system" && matchMedia(themeQuery).matches);
  document.documentElement.classList.toggle("dark", dark);
}

function subscribe(onChange: () => void) {
  const media = matchMedia(themeQuery);
  function sync() {
    applyMode();
    onChange();
  }
  function syncStorage(event: StorageEvent) {
    if (event.key === themeKey || event.key === null) {
      sessionMode = undefined;
      sync();
    }
  }
  media.addEventListener("change", sync);
  window.addEventListener("storage", syncStorage);
  window.addEventListener(themeKey, sync);
  sync();
  return () => {
    media.removeEventListener("change", sync);
    window.removeEventListener("storage", syncStorage);
    window.removeEventListener(themeKey, sync);
  };
}

function setMode(value: string) {
  if (value !== "system" && value !== "light" && value !== "dark") return;
  sessionMode = value;
  try { localStorage.setItem(themeKey, value); } catch {}
  window.dispatchEvent(new Event(themeKey));
}

export function ThemeMenu() {
  const mode = useSyncExternalStore(subscribe, getMode, () => "system" as const);
  const { label, icon: Icon } = modes[mode];

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />} aria-label={`테마 설정 · ${label}`}>
        <Icon data-icon="inline-start" aria-hidden="true" />
        {label}
        <ChevronDown data-icon="inline-end" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-36">
        <DropdownMenuRadioGroup aria-label="테마 설정" value={mode} onValueChange={setMode}>
          {Object.entries(modes).map(([value, option]) => (
            <DropdownMenuRadioItem key={value} value={value} closeOnClick>
              <option.icon aria-hidden="true" />
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
