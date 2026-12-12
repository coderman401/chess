import { DeviceInfo, isMobileOrTablet } from './device';

const UA = {
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  /** iPadOS 13+ asks for the desktop site by default and reports a Mac. */
  ipadDesktopMode:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  pixel:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  androidTablet:
    'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
};

const device = (over: Partial<DeviceInfo>): DeviceInfo => ({
  userAgent: UA.windows,
  maxTouchPoints: 0,
  coarsePointer: false,
  screenWidth: 1920,
  screenHeight: 1080,
  ...over,
});

describe('isMobileOrTablet', () => {
  it('accepts phones', () => {
    expect(
      isMobileOrTablet(
        device({
          userAgent: UA.iphone,
          maxTouchPoints: 5,
          coarsePointer: true,
          screenWidth: 390,
          screenHeight: 844,
        }),
      ),
    ).toBe(true);
    expect(
      isMobileOrTablet(
        device({
          userAgent: UA.pixel,
          uaMobile: true,
          maxTouchPoints: 5,
          coarsePointer: true,
          screenWidth: 412,
          screenHeight: 915,
        }),
      ),
    ).toBe(true);
  });

  it('accepts tablets, including an iPad that reports a Mac and Android tablets', () => {
    const ipad = { maxTouchPoints: 5, coarsePointer: true, screenWidth: 820, screenHeight: 1180 };
    expect(isMobileOrTablet(device({ userAgent: UA.ipad, ...ipad }))).toBe(true);
    expect(isMobileOrTablet(device({ userAgent: UA.ipadDesktopMode, ...ipad }))).toBe(true);
    expect(
      isMobileOrTablet(
        device({
          userAgent: UA.androidTablet,
          uaMobile: false,
          maxTouchPoints: 10,
          coarsePointer: true,
          screenWidth: 800,
          screenHeight: 1280,
        }),
      ),
    ).toBe(true);
    // the biggest iPad Pro
    expect(
      isMobileOrTablet(
        device({
          userAgent: UA.ipadDesktopMode,
          maxTouchPoints: 5,
          coarsePointer: true,
          screenWidth: 1024,
          screenHeight: 1366,
        }),
      ),
    ).toBe(true);
  });

  it('rejects desktops and laptops, however small the browser window is', () => {
    expect(isMobileOrTablet(device({ userAgent: UA.windows }))).toBe(false);
    expect(
      isMobileOrTablet(device({ userAgent: UA.mac, screenWidth: 1512, screenHeight: 982 })),
    ).toBe(false);
    expect(
      isMobileOrTablet(device({ userAgent: UA.mac, screenWidth: 1280, screenHeight: 800 })),
    ).toBe(false);
  });

  it('rejects a touch laptop whose main pointer is a mouse or trackpad', () => {
    expect(
      isMobileOrTablet(
        device({
          userAgent: UA.windows,
          maxTouchPoints: 10,
          coarsePointer: false,
          screenWidth: 1536,
          screenHeight: 864,
        }),
      ),
    ).toBe(false);
  });

  it('rejects a touch-first device with a desktop-sized screen (a big touch monitor)', () => {
    expect(
      isMobileOrTablet(
        device({
          userAgent: UA.windows,
          maxTouchPoints: 10,
          coarsePointer: true,
          screenWidth: 3840,
          screenHeight: 2160,
        }),
      ),
    ).toBe(false);
  });

  it('rejects a phone user agent on a desktop-sized screen (a spoofed UA)', () => {
    expect(
      isMobileOrTablet(device({ userAgent: UA.iphone, screenWidth: 2560, screenHeight: 1440 })),
    ).toBe(false);
  });

  it('rejects when the screen size is unknown', () => {
    expect(
      isMobileOrTablet(device({ userAgent: UA.iphone, screenWidth: 0, screenHeight: 0 })),
    ).toBe(false);
  });
});
