import { router, Href } from 'expo-router';

/**
 * Back navigation that never dead-ends: pops history when there is any,
 * otherwise (deep link, web refresh) replaces to the screen's logical parent.
 */
export function goBack(fallback: Href): void {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallback);
  }
}
