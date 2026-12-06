/** Use the viewer's local wall clock, not the API/server timezone. */
export function getHomeGreeting(now = new Date()): string {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 21) return "Good evening";
  return "Good night";
}

export function millisecondsToNextMinute(now = new Date()): number {
  return 60_000 - now.getSeconds() * 1000 - now.getMilliseconds();
}
