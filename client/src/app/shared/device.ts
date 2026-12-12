import { Injectable } from '@angular/core';

/** What the browser says about the device (read once; a plain object so it can be faked). */
export interface DeviceInfo {
  userAgent: string;
  /** `navigator.userAgentData.mobile` where the browser has it (Chromium). */
  uaMobile?: boolean;
  maxTouchPoints: number;
  /** The main pointer is imprecise (a finger), per `(pointer: coarse)`. */
  coarsePointer: boolean;
  /** The device's screen, not the window, so resizing a desktop browser changes nothing. */
  screenWidth: number;
  screenHeight: number;
}

/** Largest short side of a phone or tablet screen in CSS px (iPad Pro 12.9" is 1024). */
export const MAX_TOUCH_SCREEN_SHORT_SIDE = 1200;

const MOBILE_UA =
  /Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|PlayBook|webOS|BlackBerry|Opera Mini|IEMobile/i;

/**
 * True for a phone or tablet: the browser says so (user agent, Client Hints, or an iPad that
 * pretends to be a Mac) or the main input is a touch screen, and the screen is phone / tablet
 * sized. A desktop or laptop, even a touch one or a narrow window, is not.
 */
export function isMobileOrTablet(d: DeviceInfo): boolean {
  const claimsMobile = d.uaMobile === true || MOBILE_UA.test(d.userAgent);
  const iPadOs = /Macintosh/.test(d.userAgent) && d.maxTouchPoints > 1; // iPadOS asks for desktop sites
  const touchFirst = d.coarsePointer && d.maxTouchPoints > 0;
  const shortSide = Math.min(d.screenWidth, d.screenHeight);
  const sizedRight = shortSide > 0 && shortSide <= MAX_TOUCH_SCREEN_SHORT_SIDE;
  return (claimsMobile || iPadOs || touchFirst) && sizedRight;
}

function readDevice(): DeviceInfo {
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  let coarsePointer = false;
  try {
    coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  } catch {
    /* no matchMedia */
  }
  return {
    userAgent: nav.userAgent ?? '',
    uaMobile: nav.userAgentData?.mobile,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    coarsePointer,
    screenWidth: window.screen?.width ?? 0,
    screenHeight: window.screen?.height ?? 0,
  };
}

/** Which kind of device this is. Pass & play (one device, two players) is for phones and tablets. */
@Injectable({ providedIn: 'root' })
export class DeviceService {
  readonly isMobileOrTablet: boolean = (() => {
    try {
      return isMobileOrTablet(readDevice());
    } catch {
      return false;
    }
  })();
}
