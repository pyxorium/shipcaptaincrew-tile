/*
  Ship, Captain, and Crew's rules engine (version 1), compiled to WebAssembly (engine.wasm).

  Everything that decides a game, and nothing else: no page, no clock, no randomness
  beyond the seeded dice, no imports. The tile's page plays through it, and a host
  (Raku, or anyone) asks it the standard questions about a saved game: "here are the
  essentials (mode, day or seed, moves): is it valid, and what is the full result?",
  "describe it in a line", and "here are the days played: what is the streak?". The
  host keeps no copy of these rules.

  The rules (decisions SC4 to SC12 and SC36 in the plan): House Dice's hunt, plus a cargo
  choice and the harbor's order for the day.
  - Five dice, four rolls at most.
  - The hunt: a 6 (the ship), then a 5 (the captain), then a 4 (the crew), in that
    order; several can lock in one roll; when two dice match, the leftmost locks. The
    dice not locked are rolled again.
  - The crew is always in by roll three: a set of dice where it isn't is passed over
    for the next one (SC8), so nobody can fail in the hunt.
  - The other two dice are the cargo. Then stop, or spend a remaining roll on the left
    cargo die, the right one, or both. The new dice count even when they're worse.
  - Snake eyes (two 1s) on a roll of both sinks the cargo: score 0, the game over. A
    pair of 1s from the hunt, or made by rolling one die, doesn't sink it.
  - The harbor's order says what the cargo is worth, or how it sinks. Ten orders (ORDER_NAME):
      pair    a pair pays double                sixes   every six counts twice
      odd     only odd dice sell                light   14 minus the cargo
      eight   under eight is worth nothing      seven   exactly seven earns 10 extra
      row     two numbers in a row pay double   rough   any fresh 1 sinks the cargo
      gap     the gap between the dice, doubled
      spare   each roll not used adds 2
    Without one of these the cargo would be worth its two dice added up; rough still is.
  - The daily orders are dealt like a shuffled deck: each once every ten days, never the same
    two days running. A free game's order comes from its seed.

  The dice (SC28): each is worked out from whole numbers only. The seed gives a list of
  sets (0, 1, 2...); the first with the crew in by roll three is used. In the hunt a die
  depends on the set, the roll and its place in the row; after it, on the set and every
  cargo choice so far, in order, so each choice leads to its own dice. A daily game's
  seed is the hash of "shipcaptaincrew:YYYY-MM-DD" (the America/Denver day).

  Moves: 0 roll, 1 left, 2 right, 3 both, 4 stop (the order of the lexicon's list of move
  words, SC29). left and right name the cargo die that is thrown.

  Build: node scripts/build-engine.mjs (clang --target=wasm32, no libc).
*/

typedef unsigned int u32;
typedef unsigned long long u64;

#define ENGINE_VERSION 1
#define STD_VERSION 1
#define DICE 5
#define MAX_ROLLS 4
#define HUNT_ROLLS 3
#define MAX_SETS 64
#define MAX_MOVES 4
#define MAX_DAYS 4000
#define MISS_COST 3
#define ORDERS 10
#define O_PAIR 0
#define O_SIXES 1
#define O_ODD 2
#define O_LIGHT 3
#define O_EIGHT 4
#define O_SEVEN 5
#define O_ROW 6
#define O_ROUGH 7
#define O_GAP 8
#define O_SPARE 9

#define M_ROLL 0
#define M_LEFT 1
#define M_RIGHT 2
#define M_BOTH 3
#define M_STOP 4
#define MOVE_COUNT 5

#define P_HUNT 0
#define P_CARGO 1
#define P_OVER 2

#define E_NONE 0
#define E_STOPPED 1
#define E_LAST_ROLL 2
#define E_SUNK 3

#define MODE_NONE 0
#define MODE_DAILY 1
#define MODE_FREE 2

static const char *const MOVE_NAME[MOVE_COUNT] = { "roll", "left", "right", "both", "stop" };
static const char *const ORDER_NAME[ORDERS] = { "pair", "sixes", "odd", "light", "eight", "seven", "row", "rough", "gap", "spare" };
static const char *const ENDING_NAME[4] = { "", "stopped", "last-roll", "sunk" };
static const char *const MONTH_NAME[12] = { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" };

#ifdef __wasm__
#define EXPORT(name) __attribute__((export_name(#name)))
#else
#define EXPORT(name)          /* tools/all-seeds.c compiles these same rules for the computer itself */
#endif

/* ---- the dice ---- */
static u32 mix32(u32 x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}
#define STEP 0x9e3779b9u

static u32 set_key(u32 seed, int set) { return mix32(mix32(seed) + (u32)set * STEP); }
static int die(u32 key, int slot) { return 1 + (int)(((u64)mix32(key + (u32)slot * STEP) * 6u) >> 32); }

/* Slots: the hunt uses 8 to 28, the cargo throws 72 and up, so no two dice share one. */
static int hunt_die(u32 key, int roll, int place) { return die(key, roll * 8 + place); }
/* path: the cargo choices so far, this one included, as digits 1 to 3 in base 4. */
static int cargo_die(u32 key, int path, int which) { return die(key, 64 + path * 8 + which); }

/* The hash of "shipcaptaincrew:YYYY-MM-DD" (House Dice's seedFromString). */
EXPORT(seed_for_day) u32 seed_for_day(int year, int month, int day) {
  u32 hash = 0;
  for (const char *p = "shipcaptaincrew:"; *p; p++) hash = hash * 31u + (unsigned char)*p;
  int digits[10] = { (year / 1000) % 10, (year / 100) % 10, (year / 10) % 10, year % 10, -1,
                     (month / 10) % 10, month % 10, -1, (day / 10) % 10, day % 10 };
  for (int i = 0; i < 10; i++) hash = hash * 31u + (u32)(digits[i] < 0 ? '-' : '0' + digits[i]);
  return hash;
}

static int is_real_day(int year, int month, int day) {
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1) return 0;
  static const unsigned char LENGTH[12] = { 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31 };
  int length = LENGTH[month - 1];
  if (month == 2 && ((year % 4 == 0 && year % 100 != 0) || year % 400 == 0)) length = 29;
  return day <= length;
}

static int days_from_1970(int year, int month, int day) {
  int y = month <= 2 ? year - 1 : year;              /* the year starts in March: Feb 29 comes last */
  int era = y / 400, in_era = y - era * 400;
  int in_year = (153 * (month + (month > 2 ? -3 : 9)) + 2) / 5 + day - 1;
  return era * 146097 + in_era * 365 + in_era / 4 - in_era / 100 + in_year - 719468;
}

/* ---- the harbor's orders ---- */
/* One round of ten days: the ten orders, shuffled. */
static void shuffle(int round, int *deck) {
  for (int i = 0; i < ORDERS; i++) deck[i] = i;
  for (int i = ORDERS - 1; i > 0; i--) {
    int j = (int)(mix32((u32)round * 64u + (u32)i) % (u32)(i + 1)), t = deck[i];
    deck[i] = deck[j];
    deck[j] = t;
  }
}
static int order_for_day(int days) {
  int round = days / ORDERS, at = days % ORDERS, deck[ORDERS], before[ORDERS];
  if (at < 0) { at += ORDERS; round--; }
  shuffle(round, deck);
  shuffle(round - 1, before);
  /* A round that opens with the order the last one closed on: its first two change places. */
  if (deck[0] == before[ORDERS - 1] && at < 2) at = 1 - at;
  return deck[at];
}
static int order_for_seed(u32 seed) { return (int)(((u64)set_key(seed, 1000) * (u64)ORDERS) >> 32); }

static int worth_of(int order, int a, int b, int spare) {
  int sum = a + b, gap = a > b ? a - b : b - a;
  switch (order) {
    case O_PAIR: return gap == 0 ? sum * 2 : sum;
    case O_SIXES: return sum + (a == 6 ? 6 : 0) + (b == 6 ? 6 : 0);
    case O_ODD: return (a & 1 ? a : 0) + (b & 1 ? b : 0);
    case O_LIGHT: return 14 - sum;
    case O_EIGHT: return sum < 8 ? 0 : sum;
    case O_SEVEN: return sum == 7 ? sum + 10 : sum;
    case O_ROW: return gap == 1 ? sum * 2 : sum;
    case O_GAP: return gap * 2;
    case O_SPARE: return sum + spare * 2;
    default: return sum;                             /* rough: only the sinking differs */
  }
}

/* ---- game state ---- */
static u32 seed_, key_;
static int mode_;
static int year_, month_, day_;
static int set_;
static int order_;
static int phase_ = P_OVER;
static int ending_;
static int face_[DICE];                  /* what each place shows now; 0 before the first roll */
static int locked_[DICE];                /* the roll its die locked on (ship, captain or crew), or 0 */
static int need_;                        /* 6, 5, 4: what the hunt wants next; 3 when the crew is in */
static int thrown_[MAX_ROLLS + 1][DICE]; /* what each roll threw; 0 where a die was locked or held */
static int rolls_, crew_roll_, path_, score_;
static int cargo_place_[2];
static int move_count;
static unsigned char move_list[MAX_MOVES];

/* One roll of the hunt: throw what isn't locked, then lock the 6, the 5 and the 4 in
   turn, the leftmost when two match. */
static void hunt_roll(void) {
  rolls_++;
  for (int k = 0; k < DICE; k++) {
    if (locked_[k]) { thrown_[rolls_][k] = 0; continue; }
    face_[k] = thrown_[rolls_][k] = hunt_die(key_, rolls_, k);
  }
  for (int found = 1; found && need_ > 3;) {
    found = 0;
    for (int k = 0; k < DICE; k++) {
      if (!locked_[k] && face_[k] == need_) { locked_[k] = rolls_; need_--; found = 1; break; }
    }
  }
  if (need_ > 3) return;
  crew_roll_ = rolls_;
  phase_ = P_CARGO;
  int n = 0;
  for (int k = 0; k < DICE; k++) if (!locked_[k]) cargo_place_[n++] = k;
}

static void clear_board(void) {
  for (int k = 0; k < DICE; k++) {
    face_[k] = locked_[k] = 0;
    for (int r = 0; r <= MAX_ROLLS; r++) thrown_[r][k] = 0;
  }
  need_ = 6;
  rolls_ = crew_roll_ = path_ = score_ = 0;
  cargo_place_[0] = cargo_place_[1] = -1;
  ending_ = E_NONE;
  move_count = 0;
  phase_ = P_HUNT;
}

/* Find the seed's first set with the crew in by roll three (SC8), then lay the table.
   No seed needs more than MAX_SETS (tools/all-seeds.c tries all 2^32). */
static int start(u32 seed) {
  seed_ = seed;
  for (set_ = 0; set_ < MAX_SETS; set_++) {
    key_ = set_key(seed, set_);
    clear_board();
    while (phase_ == P_HUNT && rolls_ < HUNT_ROLLS) hunt_roll();
    if (phase_ == P_CARGO) { clear_board(); return 1; }
  }
  clear_board();
  phase_ = P_OVER;
  mode_ = MODE_NONE;
  return 0;
}

EXPORT(start_daily) int start_daily(int year, int month, int day) {
  if (!is_real_day(year, month, day)) { clear_board(); phase_ = P_OVER; mode_ = MODE_NONE; return 0; }
  mode_ = MODE_DAILY;
  year_ = year; month_ = month; day_ = day;
  order_ = order_for_day(days_from_1970(year, month, day));
  return start(seed_for_day(year, month, day));
}

EXPORT(start_free) int start_free(u32 seed) {
  mode_ = MODE_FREE;
  order_ = order_for_seed(seed);
  return start(seed);
}

/* What the cargo is worth as it stands. */
static int worth_now(void) {
  if (!crew_roll_) return 0;
  return worth_of(order_, face_[cargo_place_[0]], face_[cargo_place_[1]], MAX_ROLLS - rolls_);
}

static void finish(int ending) {
  ending_ = ending;
  phase_ = P_OVER;
  score_ = ending == E_SUNK ? 0 : worth_now();
}

/* One move; 1 done, 0 refused (nothing changes). */
EXPORT(move) int move(int code) {
  if (phase_ == P_OVER || move_count >= MAX_MOVES || code < 0 || code >= MOVE_COUNT) return 0;
  if ((phase_ == P_HUNT) != (code == M_ROLL)) return 0;
  move_list[move_count++] = (unsigned char)code;
  if (code == M_ROLL) { hunt_roll(); return 1; }
  if (code == M_STOP) { finish(E_STOPPED); return 1; }
  rolls_++;
  path_ = path_ * 4 + code;
  int ones = 0;                            /* fresh 1s */
  for (int i = 0; i < 2; i++) {
    if (!(code & (i + 1))) continue;     /* left is 1, right is 2, both is 3 */
    int k = cargo_place_[i];
    face_[k] = thrown_[rolls_][k] = cargo_die(key_, path_, i);
    if (face_[k] == 1) ones++;
  }
  if (ones == 2 || (order_ == O_ROUGH && ones)) finish(E_SUNK);
  else if (rolls_ == MAX_ROLLS) finish(E_LAST_ROLL);
  return 1;
}

/* ---- reading the game ---- */
EXPORT(engine_version) int engine_version(void) { return ENGINE_VERSION; }
EXPORT(dice_count) int dice_count(void) { return DICE; }
EXPORT(max_rolls) int max_rolls(void) { return MAX_ROLLS; }
EXPORT(max_moves) int max_moves(void) { return MAX_MOVES; }
EXPORT(phase) int phase(void) { return phase_; }
EXPORT(face) int face(int k) { return (k >= 0 && k < DICE) ? face_[k] : 0; }
EXPORT(locked_on) int locked_on(int k) { return (k >= 0 && k < DICE) ? locked_[k] : 0; }
EXPORT(thrown) int thrown(int roll, int k) { return (roll >= 1 && roll <= rolls_ && k >= 0 && k < DICE) ? thrown_[roll][k] : 0; }
EXPORT(cargo_place) int cargo_place(int i) { return (i == 0 || i == 1) ? cargo_place_[i] : -1; }
EXPORT(rolls) int rolls(void) { return rolls_; }
EXPORT(crew_roll) int crew_roll(void) { return crew_roll_; }
EXPORT(ending) int ending(void) { return ending_; }
EXPORT(score) int score(void) { return score_; }
EXPORT(order) int order(void) { return order_; }
EXPORT(worth) int worth(void) { return ending_ == E_SUNK ? 0 : worth_now(); }
EXPORT(set_number) int set_number(void) { return set_; }
EXPORT(move_total) int move_total(void) { return move_count; }
EXPORT(move_at) int move_at(int i) { return (i >= 0 && i < move_count) ? move_list[i] : -1; }
EXPORT(game_seed) u32 game_seed(void) { return seed_; }
EXPORT(game_mode) int game_mode(void) { return mode_; }

/* ---- the standard questions (version 1) ----
   A host writes a saved game's moves (as numbers, one byte each, in the order of the
   lexicon's move words) at std_input(), then calls std_check_daily or std_check_free.
   1: valid, and std_output() holds the full result as JSON (the record's fields as the
   game sends them). 0: not valid, and std_output() holds the reason in plain words.
   After a check, std_label() and std_line() write the game's label and one-line
   description there. Lengths in bytes (UTF-8). */
static union { unsigned char bytes[MAX_DAYS * 4]; int days[MAX_DAYS]; } input_;
static char out[1024];
static int out_len;

static void put_char(char c) { if (out_len < (int)sizeof(out)) out[out_len++] = c; }
static void put_str(const char *s) { while (*s) put_char(*s++); }
static void put_uint(u32 v) {
  char tmp[12];
  int n = 0;
  do { tmp[n++] = (char)('0' + v % 10u); v /= 10u; } while (v);
  while (n) put_char(tmp[--n]);
}
static void put_2(int v) { put_char((char)('0' + (v / 10) % 10)); put_char((char)('0' + v % 10)); }
static void put_quoted(const char *s) { put_char('"'); put_str(s); put_char('"'); }

static void put_label(void) {
  put_str("Ship, Captain, and Crew \xC2\xB7 ");
  if (mode_ == MODE_DAILY) {
    put_str("daily, ");
    put_str(MONTH_NAME[month_ - 1]);
    put_char(' ');
    put_uint((u32)day_);
  } else {
    put_str("free play");
  }
}

static void put_result(void) {
  put_str("{\"mode\":");
  if (mode_ == MODE_DAILY) {
    put_str("\"daily\",\"day\":\"");
    put_uint((u32)year_);
    put_char('-'); put_2(month_);
    put_char('-'); put_2(day_);
    put_char('"');
  } else {
    put_str("\"free\",\"seed\":");
    put_uint(seed_);
  }
  put_str(",\"order\":"); put_quoted(ORDER_NAME[order_]);
  put_str(",\"moves\":[");
  for (int i = 0; i < move_count; i++) {
    if (i) put_char(',');
    put_quoted(MOVE_NAME[move_list[i]]);
  }
  put_str("],\"ending\":"); put_quoted(ENDING_NAME[ending_]);
  put_str(",\"crewRoll\":"); put_uint((u32)crew_roll_);
  put_str(",\"rolls\":"); put_uint((u32)rolls_);
  put_str(",\"cargo\":["); put_uint((u32)face_[cargo_place_[0]]);
  put_char(','); put_uint((u32)face_[cargo_place_[1]]);
  put_str("],\"score\":"); put_uint((u32)score_);
  put_char('}');
}

EXPORT(std_version) int std_version(void) { return STD_VERSION; }
EXPORT(std_input) unsigned char *std_input(void) { return input_.bytes; }
EXPORT(std_input_cap) int std_input_cap(void) { return (int)sizeof(input_.bytes); }
EXPORT(std_output) char *std_output(void) { return out; }
EXPORT(std_output_len) int std_output_len(void) { return out_len; }

EXPORT(std_move_name) int std_move_name(int code) {
  out_len = 0;
  if (code >= 0 && code < MOVE_COUNT) put_str(MOVE_NAME[code]);
  return out_len;
}

EXPORT(std_order_name) int std_order_name(int i) {
  out_len = 0;
  if (i >= 0 && i < ORDERS) put_str(ORDER_NAME[i]);
  return out_len;
}

static int refuse(const char *why, int index) {
  out_len = 0;
  put_str(why);
  if (index >= 0) {
    put_str(" (move ");
    put_uint((u32)index + 1u);
    if (input_.bytes[index] < MOVE_COUNT) { put_str(", "); put_str(MOVE_NAME[input_.bytes[index]]); }
    put_char(')');
  }
  return 0;
}

static int check_moves(int n) {
  if (n < 0 || n > MAX_MOVES) return refuse("too many moves", -1);
  for (int i = 0; i < n; i++) {
    if (input_.bytes[i] >= MOVE_COUNT) return refuse("not a move", i);
    if (phase_ == P_OVER) return refuse("a move after the game ended", i);
    if (!move(input_.bytes[i])) return refuse("a move the rules don't allow there", i);
  }
  if (phase_ != P_OVER) return refuse("the game isn't over after the last move", -1);
  out_len = 0;
  put_result();
  return 1;
}

EXPORT(std_check_daily) int std_check_daily(int year, int month, int day, int n) {
  if (!start_daily(year, month, day)) return refuse("not a real day", -1);
  return check_moves(n);
}

EXPORT(std_check_free) int std_check_free(u32 seed, int n) {
  if (!start_free(seed)) return refuse("no dice for that seed", -1);
  return check_moves(n);
}

/* The current game's result as JSON (the page builds its record from this), or nothing
   if the game isn't over. */
EXPORT(std_result) int std_result(void) {
  out_len = 0;
  if (phase_ == P_OVER && mode_ != MODE_NONE && ending_ != E_NONE) put_result();
  return out_len;
}

/* "Ship, Captain, and Crew · daily, Dec 22" or "Ship, Captain, and Crew · free play". */
EXPORT(std_label) int std_label(void) {
  out_len = 0;
  if (mode_ != MODE_NONE) put_label();
  return out_len;
}

/* "...: home with 11, after one gamble" / "...: home with 7, no gambles" / "...: the cargo sank, after two gambles". */
EXPORT(std_line) int std_line(void) {
  static const char *const GAMBLES[4] = { "no gambles", "after one gamble", "after two gambles", "after three gambles" };
  out_len = 0;
  if (mode_ == MODE_NONE || phase_ != P_OVER) return 0;
  put_label();
  if (ending_ == E_SUNK) put_str(": the cargo sank");
  else { put_str(": home with "); put_uint((u32)score_); }
  put_str(", ");
  put_str(GAMBLES[rolls_ - crew_roll_]);
  return out_len;
}

/* ---- the streak (SC12, SC30) ----
   One more question, beside the standard ones. The host writes the days the player saved a
   daily game at std_input(), each a whole number of days since 1970-01-01, four bytes, little
   end first, in any order; then calls std_streak with how many, and today. 1: std_output()
   holds {"current":17,"longest":20}. Days after today are left out and a day given twice counts
   once. Each day played adds 1; each day missed takes 3 off, never below 0; today isn't missed
   until it's over. */
EXPORT(std_days_cap) int std_days_cap(void) { return MAX_DAYS; }

EXPORT(std_streak) int std_streak(int n, int year, int month, int day) {
  if (n < 0 || n > MAX_DAYS) return refuse("too many days", -1);
  if (!is_real_day(year, month, day)) return refuse("not a real day", -1);
  int today = days_from_1970(year, month, day);
  int *d = input_.days, count = 0;
  for (int i = 0; i < n; i++) if (d[i] <= today && d[i] >= -354285) d[count++] = d[i];   /* from the year 1000 */
  for (int gap = count / 2; gap > 0; gap /= 2) {
    for (int i = gap; i < count; i++) {
      int v = d[i], j = i;
      for (; j >= gap && d[j - gap] > v; j -= gap) d[j] = d[j - gap];
      d[j] = v;
    }
  }
  int current = 0, longest = 0;
  for (int i = 0; i < count; i++) {
    if (i && d[i] == d[i - 1]) continue;
    if (i) {
      current -= MISS_COST * (d[i] - d[i - 1] - 1);
      if (current < 0) current = 0;
    }
    if (++current > longest) longest = current;
  }
  if (count && d[count - 1] < today) {
    current -= MISS_COST * (today - d[count - 1] - 1);
    if (current < 0) current = 0;
  }
  out_len = 0;
  put_str("{\"current\":"); put_uint((u32)current);
  put_str(",\"longest\":"); put_uint((u32)longest);
  put_char('}');
  return 1;
}
