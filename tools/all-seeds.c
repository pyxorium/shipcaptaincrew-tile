/*
  Every seed there is (all 4,294,967,296) through the engine's own search for a set of dice with the crew in by
  roll three: shows that none comes near the engine's limit of 64 sets. Compiles the engine's own source for the
  computer itself. Slow (minutes), so it isn't part of npm test; needed again only if the dice change.

    clang -O3 -o all-seeds tools/all-seeds.c
    all-seeds 0 4          one part of four (0 to 3), so they can run side by side
*/
#include <stdio.h>
#include <stdlib.h>
#include "../engine/shipcaptaincrew.c"

int main(int argc, char **argv) {
  u64 part = argc > 1 ? strtoull(argv[1], 0, 10) : 0, parts = argc > 2 ? strtoull(argv[2], 0, 10) : 1;
  u64 from = (part << 32) / parts, to = ((part + 1) << 32) / parts;
  int most = 0; u32 at = 0; u64 total = 0, none = 0;
  for (u64 s = from; s < to; s++) {
    if (!start_free((u32)s)) { none++; continue; }
    total += (u64)set_ + 1;
    if (set_ + 1 > most) { most = set_ + 1; at = (u32)s; }
  }
  printf("seeds %llu to %llu: most sets tried %d (seed %u), average %.3f, seeds with none %llu\n",
         from, to - 1, most, at, (double)total / (double)(to - from), none);
  return none != 0;
}
