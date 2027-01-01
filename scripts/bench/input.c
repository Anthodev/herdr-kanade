/* Pointer and keyboard events for the bench, through KWin's org_kde_kwin_fake_input.
 *
 * Runs only inside the bench's sandbox (KANADE_BENCH_ROOT and its private runtime
 * folder), so it can never move the pointer of the session in use. Actions are listed in
 * the `input` script. The start is after nagi-shell's fake-pointer.c, by the same author.
 */
#include <linux/input-event-codes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <wayland-client.h>
#include "fake-input.h"

static struct wl_display *display;
static struct org_kde_kwin_fake_input *device;

static void die(const char *what) { fprintf(stderr, "bench-input: %s\n", what); exit(2); }
static void sync_now(void) { if (wl_display_roundtrip(display) < 0) die("the compositor is gone"); }
static double now_ms(void) { struct timespec t; clock_gettime(CLOCK_REALTIME, &t); return t.tv_sec * 1e3 + t.tv_nsec / 1e6; }
static void pause_ms(double ms) {
	struct timespec t = { (time_t)(ms / 1000), (long)((ms - 1000 * (long)(ms / 1000)) * 1e6) };
	nanosleep(&t, NULL);
}

static void on_global(void *d, struct wl_registry *r, uint32_t name, const char *iface, uint32_t version) {
	(void)d;
	if (!strcmp(iface, org_kde_kwin_fake_input_interface.name))
		device = wl_registry_bind(r, name, &org_kde_kwin_fake_input_interface, version < 5 ? version : 5);
}
static void on_remove(void *d, struct wl_registry *r, uint32_t name) { (void)d; (void)r; (void)name; }
static const struct wl_registry_listener listener = { on_global, on_remove };

static void move(double x, double y) {
	org_kde_kwin_fake_input_pointer_motion_absolute(device, wl_fixed_from_double(x), wl_fixed_from_double(y));
	sync_now();
}
static void button(uint32_t b, int down) { org_kde_kwin_fake_input_button(device, b, down ? 1 : 0); sync_now(); }
static void click(uint32_t b) { button(b, 1); pause_ms(40); button(b, 0); }
/* KWin makes a new keyboard for each client, and the window loses the first key it sends.
 * A lone Shift takes that place: it types nothing. */
static void raw_key(uint32_t k, int down) { org_kde_kwin_fake_input_keyboard_key(device, k, down ? 1 : 0); sync_now(); pause_ms(8); }
static void key(uint32_t k, int down) {
	static int warm;
	if (!warm) { warm = 1; raw_key(KEY_LEFTSHIFT, 1); raw_key(KEY_LEFTSHIFT, 0); pause_ms(60); }
	raw_key(k, down);
}
static void glide(double x, double y, double tx, double ty, double ms) {
	int steps = ms / 8 < 2 ? 2 : (int)(ms / 8);
	for (int i = 0; i <= steps; i++) { move(x + (tx - x) * i / steps, y + (ty - y) * i / steps); if (i < steps) pause_ms(8); }
}

/* Physical keys of a US keyboard, the virtual KWin's own. */
static const struct { const char *name; uint32_t code; } keys[] = {
	{"escape", KEY_ESC}, {"enter", KEY_ENTER}, {"tab", KEY_TAB}, {"space", KEY_SPACE}, {"backspace", KEY_BACKSPACE},
	{"delete", KEY_DELETE}, {"up", KEY_UP}, {"down", KEY_DOWN}, {"left", KEY_LEFT}, {"right", KEY_RIGHT},
	{"home", KEY_HOME}, {"end", KEY_END}, {"pageup", KEY_PAGEUP}, {"pagedown", KEY_PAGEDOWN}, {"menu", KEY_COMPOSE},
	{"ctrl", KEY_LEFTCTRL}, {"shift", KEY_LEFTSHIFT}, {"alt", KEY_LEFTALT}, {"super", KEY_LEFTMETA},
	{"f1", KEY_F1}, {"f2", KEY_F2}, {"f3", KEY_F3}, {"f4", KEY_F4}, {"f5", KEY_F5}, {"f6", KEY_F6}, {"f7", KEY_F7},
	{"f8", KEY_F8}, {"f9", KEY_F9}, {"f10", KEY_F10}, {"f11", KEY_F11}, {"f12", KEY_F12},
	{"a", KEY_A}, {"b", KEY_B}, {"c", KEY_C}, {"d", KEY_D}, {"e", KEY_E}, {"f", KEY_F}, {"g", KEY_G}, {"h", KEY_H},
	{"i", KEY_I}, {"j", KEY_J}, {"k", KEY_K}, {"l", KEY_L}, {"m", KEY_M}, {"n", KEY_N}, {"o", KEY_O}, {"p", KEY_P},
	{"q", KEY_Q}, {"r", KEY_R}, {"s", KEY_S}, {"t", KEY_T}, {"u", KEY_U}, {"v", KEY_V}, {"w", KEY_W}, {"x", KEY_X},
	{"y", KEY_Y}, {"z", KEY_Z}, {"1", KEY_1}, {"2", KEY_2}, {"3", KEY_3}, {"4", KEY_4}, {"5", KEY_5}, {"6", KEY_6},
	{"7", KEY_7}, {"8", KEY_8}, {"9", KEY_9}, {"0", KEY_0}, {",", KEY_COMMA}, {".", KEY_DOT}, {"/", KEY_SLASH},
	{"-", KEY_MINUS}, {"=", KEY_EQUAL}, {"`", KEY_GRAVE}, {";", KEY_SEMICOLON},
};
static uint32_t code_of(const char *name) {
	for (size_t i = 0; i < sizeof keys / sizeof *keys; i++) if (!strcasecmp(keys[i].name, name)) return keys[i].code;
	fprintf(stderr, "bench-input: no key named \"%s\"\n", name); exit(2);
}
static void chord(const char *text) {
	char copy[128]; uint32_t held[8]; int n = 0;
	snprintf(copy, sizeof copy, "%s", text);
	for (char *part = strtok(copy, "+"); part && n < 8; part = strtok(NULL, "+")) held[n++] = code_of(part);
	for (int i = 0; i < n; i++) key(held[i], 1);
	for (int i = n; i-- > 0;) key(held[i], 0);
}
static void type(const char *text) {
	for (; *text; text++) {
		char one[2] = { *text, 0 };
		int upper = *text >= 'A' && *text <= 'Z';
		uint32_t code = *text == ' ' ? KEY_SPACE : *text == '\n' ? KEY_ENTER : code_of(one);
		if (upper) key(KEY_LEFTSHIFT, 1);
		key(code, 1); key(code, 0);
		if (upper) key(KEY_LEFTSHIFT, 0);
	}
}

int main(int argc, char **argv) {
	const char *root = getenv("KANADE_BENCH_ROOT"), *run = getenv("XDG_RUNTIME_DIR");
	if (!root || !run || strncmp(root, "/var/tmp/kanade-bench.", 22) || strncmp(run, root, strlen(root)) || strcmp(run + strlen(root), "/run"))
		die("only runs in the bench");
	if (!(display = wl_display_connect("kanade-bench"))) die("no bench display");
	wl_registry_add_listener(wl_display_get_registry(display), &listener, NULL);
	sync_now();
	if (!device) die("KWin has no fake input");
	org_kde_kwin_fake_input_authenticate(device, "kanade-bench", "drive the bench");
	sync_now();

	double x = 0, y = 0;
	int i = 1;
#define NUM (i < argc ? atof(argv[i++]) : (die("a number is missing"), 0.0))
#define WORD (i < argc ? argv[i++] : (die("a word is missing"), ""))
	while (i < argc) {
		const char *verb = argv[i++];
		if (!strcmp(verb, "move")) { x = NUM; y = NUM; move(x, y); }
		else if (!strcmp(verb, "shift-click")) {
			x = NUM; y = NUM; move(x, y); key(KEY_LEFTSHIFT, 1); pause_ms(60); click(BTN_LEFT); pause_ms(30); key(KEY_LEFTSHIFT, 0);
		}
		else if (!strcmp(verb, "click") || !strcmp(verb, "right") || !strcmp(verb, "middle") || !strcmp(verb, "double")) {
			uint32_t b = verb[0] == 'r' ? BTN_RIGHT : verb[0] == 'm' ? BTN_MIDDLE : BTN_LEFT;
			x = NUM; y = NUM; move(x, y); pause_ms(60); click(b);
			if (verb[0] == 'd') { pause_ms(60); click(b); }
		}
		else if (!strcmp(verb, "down")) { x = NUM; y = NUM; move(x, y); pause_ms(60); button(BTN_LEFT, 1); }
		else if (!strcmp(verb, "release")) button(BTN_LEFT, 0);
		else if (!strcmp(verb, "drag") || !strcmp(verb, "glide")) {
			int held = verb[0] == 'd';
			double tx, ty, ms = 300;
			x = NUM; y = NUM; tx = NUM; ty = NUM;
			if (i < argc && argv[i][0] >= '0' && argv[i][0] <= '9') ms = NUM;
			move(x, y); if (held) { pause_ms(60); button(BTN_LEFT, 1); }
			glide(x, y, tx, ty, ms); if (held) { pause_ms(60); button(BTN_LEFT, 0); }
		}
		else if (!strcmp(verb, "scroll")) {
			double px; x = NUM; y = NUM; px = NUM; move(x, y); pause_ms(30);
			for (double left = px; left != 0;) {
				double step = left > 15 ? 15 : left < -15 ? -15 : left;
				org_kde_kwin_fake_input_axis(device, WL_POINTER_AXIS_VERTICAL_SCROLL, wl_fixed_from_double(step));
				sync_now(); pause_ms(8); left -= step;
			}
		}
		else if (!strcmp(verb, "key")) chord(WORD);
		else if (!strcmp(verb, "text")) type(WORD);
		else if (!strcmp(verb, "wait")) pause_ms(NUM);
		else if (!strcmp(verb, "stamp")) printf("%.1f\n", now_ms());
		else { fprintf(stderr, "bench-input: unknown \"%s\"\n", verb); return 2; }
	}
	sync_now();
	wl_display_disconnect(display);
	return 0;
}
