export function matchesSafeWord(input: string, safeWord: string): boolean {
  return input.trim().toLowerCase() === safeWord.trim().toLowerCase() && safeWord.trim().length > 0;
}
