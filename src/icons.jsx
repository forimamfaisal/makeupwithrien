// Kubai duotone icons. Copyright (c) 2026 Kubai087 and contributors.
// Static 16-grid exports; the two tones inherit the control's foreground.
import React, { useId } from "react";
import paths from "./icon-paths.json";

function icon(name) {
  function Icon({ size = 24, strokeWidth = 1.75, className = "", ...props }) {
    const id = useId().replaceAll(":", "");
    const markup = paths[name].replaceAll("__K__", id);
    return <svg width={size} height={size} viewBox="0 0 16 16" fill="none" strokeWidth={strokeWidth} className={`app-icon ${className}`.trim()} data-icon={name} aria-hidden="true" focusable="false" {...props} dangerouslySetInnerHTML={{ __html: markup }} />;
  }
  Icon.displayName = `Kubai${name}`;
  return Icon;
}

export const ArrowUpRight = icon("arrow-up-right");
export const ArrowDownLeft = icon("arrow-down-left");
export const ArrowLeft = icon("arrow-left");
export const ArrowRight = icon("arrow-right");
export const CalendarDays = icon("calendar-days");
export const Clock = icon("clock");
export const Clock3 = Clock;
export const ChevronDown = icon("chevron-down");
export const ChevronLeft = icon("chevron-left");
export const ChevronRight = icon("chevron-right");
export const MessageCircle = icon("message-circle");
export const BellRing = icon("bell-ring");
export const Smartphone = icon("smartphone");
export const Check = icon("check");
export const ClipboardPaste = icon("clipboard-paste");
export const ExternalLink = icon("external-link");
export const FileSpreadsheet = icon("file-spreadsheet");
export const RefreshCw = icon("rotate-cw");
export const MapPin = icon("map-pin");
export const Plus = icon("plus");
export const X = icon("x");
export const LayoutDashboard = icon("layout-dashboard");
export const ReceiptText = icon("receipt");
export const SlidersHorizontal = icon("sliders");
export const Flower2 = icon("flower");
export const LogOut = icon("log-out");
export const CircleCheck = icon("circle-check");
export const CheckCircle2 = CircleCheck;
export const Download = icon("download");
export const Copy = icon("copy");
export const Search = icon("search");
export const CircleDollarSign = icon("currency-dollar");
export const Users = icon("users");
export const LockKeyhole = icon("lock-keyhole");
export const Settings2 = icon("settings");
export const Sparkles = icon("sparkles");
export const Pencil = icon("pencil");
export const Mail = icon("mail");
export const Ellipsis = icon("more-horizontal");
export const Trash2 = icon("trash");
export const Menu = icon("menu");
export const Pause = icon("pause");
export const Play = icon("play");
export const Fullscreen = icon("fullscreen");
