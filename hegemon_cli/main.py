"""
HEGEMON — console client

A pretty CLI for the HEGEMON data layer: inspect the live world database
(nations, resources, militaries), trigger the weekly data sync and jump
into the game.

Examples:
  hegemon                        # banner + help
  hegemon status                 # data API / store health
  hegemon countries --sort oil   # rank nations by oil
  hegemon dossier china          # full country dossier
  hegemon resources cereal --top 8
  hegemon military --top 10
  hegemon wars                   # historical validation table
  hegemon open                   # open the game in your browser
  hegemon sync                   # pull fresh World Bank figures now
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import webbrowser

import requests
from pyfiglet import figlet_format
from rich.console import Console
from rich.panel import Panel
from rich.table import Table
from rich import box

console = Console()

DEFAULT_API = os.environ.get("HEGEMON_API", "http://localhost:4173")
DEFAULT_WEB = os.environ.get("HEGEMON_WEB", "http://localhost:5173")

# (real, predicted, ratio) — see scripts/war-validation.mjs
WARS = [
    ("Battle of France", 1940, 46, 48),
    ("Gulf War ground offensive", 1991, 5, 8),
    ("Six-Day War", 1967, 6, 12),
    ("Battle of Stalingrad", 1942, 183, 76),
    ("Battle of Normandy", 1944, 77, 68),
    ("Battle of Kursk", 1943, 49, 68),
    ("Russia-Ukraine war", 2022, 1750, 1132),
    ("Iran-Iraq war", 1980, 2890, 1220),
    ("Korean War", 1950, 1128, 792),
]

RES_ORDER = ["oil", "gas", "cereal", "livestock", "fisheries", "water", "steel", "minerals", "pop", "gdp"]


# ---------------------------------------------------------------- helpers
def banner() -> None:
    try:
        art = figlet_format("HEGEMON", font="ansi_shadow")
    except Exception:
        art = figlet_format("HEGEMON", font="slant")
    console.print(f"[bold cyan]{art}[/bold cyan]")
    console.print(
        "[dim]real-time world strategy[/dim]  ·  "
        "[yellow]175 nations · real data · wars validated against history[/yellow]"
    )
    console.print()


def api_base() -> str:
    return DEFAULT_API.rstrip("/")


def get(path: str, timeout: float = 8.0):
    try:
        r = requests.get(f"{api_base()}{path}", timeout=timeout)
        r.raise_for_status()
        return r.json()
    except requests.ConnectionError:
        console.print("[red]✗[/red] Data API is not running.")
        console.print("   Start it with:  [bold]npm run server[/bold]  (or [bold]npm run dev[/bold])")
        console.print(f"   Expected at:    [cyan]{api_base()}[/cyan]")
        sys.exit(1)
    except Exception as e:  # noqa: BLE001
        console.print(f"[red]✗[/red] Request failed: {e}")
        sys.exit(1)


def post(path: str, timeout: float = 10.0):
    try:
        r = requests.post(f"{api_base()}{path}", timeout=timeout)
        r.raise_for_status()
        return r.json()
    except Exception as e:  # noqa: BLE001
        console.print(f"[red]✗[/red] Request failed: {e}")
        sys.exit(1)


def load_countries() -> list[dict]:
    return get("/api/countries")["countries"]


def find_country(countries: list[dict], query: str) -> dict | None:
    q = query.strip().lower()
    exact = [c for c in countries if c["name"].lower() == q]
    if exact:
        return exact[0]
    partial = [c for c in countries if q in c["name"].lower()]
    if len(partial) == 1:
        return partial[0]
    if partial:
        console.print(f"[yellow]?[/yellow] Ambiguous — did you mean:")
        for c in partial[:8]:
            console.print(f"    • {c['name']}")
        sys.exit(1)
    return None


def mil_index(c: dict) -> float:
    return (
        (c.get("personnel") or 0)
        + (c.get("tanks") or 0) * 0.5
        + (c.get("aircraft") or 0) * 3
        + (c.get("naval") or 0) * 5
    )


def fmt(v) -> str:
    if v is None:
        return "—"
    if isinstance(v, float):
        v = round(v, 1)
    if isinstance(v, int) and abs(v) >= 1000:
        return f"{v:,}"
    return str(v)


# ---------------------------------------------------------------- commands
def cmd_status(_args) -> None:
    s = get("/api/status")
    table = Table(title="HEGEMON data layer", box=box.SIMPLE_HEAVY, show_header=True)
    table.add_column("Field", style="cyan")
    table.add_column("Value")
    table.add_row("API", f"[green]online[/green] · {api_base()}")
    table.add_row("Store", s.get("store", "?"))
    table.add_row("Countries", fmt(s.get("countries", 0)))
    table.add_row(
        "Live sources",
        "[green]World Bank connected[/green]" if s.get("liveSources") else "[yellow]snapshot only[/yellow]",
    )
    table.add_row("Last sync", s.get("syncedAt") or "never")
    table.add_row("Sync running", "yes" if s.get("syncRunning") else "no")
    if s.get("lastError"):
        table.add_row("Last error", f"[red]{s['lastError']}[/red]")
    console.print(table)
    console.print("[dim]weekly refresh: npm run data:sync  ·  or: hegemon sync[/dim]")


def cmd_sync(_args) -> None:
    st = get("/api/status")
    if st.get("syncRunning"):
        console.print("[yellow]·[/yellow] A sync is already running, waiting for it…")
    else:
        post("/api/sync")
        console.print("[green]✓[/green] Sync started — pulling World Bank figures…")
    with console.status("[cyan]syncing[/cyan]") as status:
        for _ in range(120):
            time.sleep(2)
            s = get("/api/status")
            if not s.get("syncRunning"):
                break
            status.update(f"[cyan]syncing[/cyan] ({s.get('countries', '?')} countries)")
    final = get("/api/status")
    for line in (final.get("syncLog") or [])[-10:]:
        if str(line).startswith("WARN"):
            console.print(f"[yellow]![/yellow] {line}")
        else:
            console.print(f"[dim]  · {line}[/dim]")
    if final.get("lastError"):
        console.print(f"[red]✗[/red] {final['lastError']}")
    elif not final.get("liveSources"):
        console.print("[yellow]△[/yellow] partial sync — previous values kept for failed indicators")
    else:
        console.print(f"[green]✓[/green] Live World Bank data updated {final.get('syncedAt')}")


def cmd_countries(args) -> None:
    countries = load_countries()
    if args.region:
        countries = [c for c in countries if (c.get("region") or "").lower() == args.region.lower()]
    if args.search:
        countries = [c for c in countries if args.search.lower() in c["name"].lower()]

    key = args.sort
    reverse = key != "name"
    countries.sort(key=lambda c: (c.get("name", "").lower() if key == "name" else -(c.get(key) or 0)))

    table = Table(title=f"Nations ({len(countries)})", box=box.SIMPLE_HEAVY)
    table.add_column("Country", style="cyan")
    table.add_column("Region", style="dim")
    table.add_column("Pop (M)", justify="right")
    table.add_column("GDP ($B)", justify="right")
    table.add_column("Oil", justify="right")
    table.add_column("Cereal", justify="right")
    table.add_column("Personnel (k)", justify="right")

    for c in countries[: args.limit]:
        table.add_row(
            c["name"],
            c.get("region") or "—",
            fmt(c.get("pop")),
            fmt(c.get("gdp")),
            fmt(c.get("oil")),
            fmt(c.get("cereal")),
            fmt(c.get("personnel")),
        )
    console.print(table)
    if len(countries) > args.limit:
        console.print(f"[dim]… {len(countries) - args.limit} more (use --limit)[/dim]")


def cmd_dossier(args) -> None:
    countries = load_countries()
    c = find_country(countries, args.country)
    if not c:
        console.print(f"[red]✗[/red] No nation matches '{args.country}'")
        sys.exit(1)

    res_rows = [
        ("Oil", c.get("oil"), "thousand bbl/day"),
        ("Natural gas", c.get("gas"), "bcm/year"),
        ("Cereal", c.get("cereal"), "million t/year"),
        ("Livestock", c.get("livestock"), "million t meat"),
        ("Fisheries", c.get("fisheries"), "million t"),
        ("Water", c.get("water"), "km³/year"),
        ("Steel", c.get("steel"), "million t/year"),
        ("Minerals", c.get("minerals"), "iron+coal+ore Mt"),
        ("Population", c.get("pop"), "millions"),
        ("Economy", c.get("gdp"), "billion USD"),
    ]
    res_table = Table(box=box.SIMPLE, show_header=True)
    res_table.add_column("Resource", style="yellow")
    res_table.add_column("Value", justify="right")
    res_table.add_column("Unit", style="dim")
    for name, val, unit in res_rows:
        res_table.add_row(name, fmt(val), unit)

    mil_table = Table(box=box.SIMPLE, show_header=True)
    mil_table.add_column("Armed forces", style="yellow")
    mil_table.add_column("Value", justify="right")
    mil_table.add_row("Active personnel", f"{fmt(c.get('personnel'))} k")
    mil_table.add_row("Main battle tanks", fmt(c.get("tanks")))
    mil_table.add_row("Military aircraft", fmt(c.get("aircraft")))
    mil_table.add_row("Naval vessels", fmt(c.get("naval")))
    mil_table.add_row("Military spending", (f"{c['milGdp']} % of GDP" if c.get("milGdp") is not None else "—"))
    mil_table.add_row("Power index", fmt(round(mil_index(c))))

    head = Panel(
        f"[bold]{c['name']}[/bold]\n"
        f"[dim]{c.get('region') or '—'}[/dim]   ·   "
        f"{fmt(c.get('pop'))} M people   ·   ${fmt(c.get('gdp'))} B GDP",
        box=box.DOUBLE_EDGE,
        border_style="cyan",
    )
    console.print(head)

    grid = Table.grid()
    grid.add_column(justify="center")
    grid.add_column(justify="center")
    grid.add_column(justify="center")
    grid.add_row(res_table, mil_table)
    console.print(grid)
    console.print(
        "[dim]Sources: World Bank (live) · FAO · EIA · World Steel · IISS — "
        "refresh with: hegemon sync[/dim]"
    )


def cmd_resources(args) -> None:
    if args.key not in RES_ORDER:
        console.print(f"[red]✗[/red] Unknown resource '{args.key}'. Options: {', '.join(RES_ORDER)}")
        sys.exit(1)
    countries = load_countries()
    countries.sort(key=lambda c: -(c.get(args.key) or 0))

    table = Table(title=f"Top producers — {args.key}", box=box.SIMPLE_HEAVY)
    table.add_column("#", style="dim")
    table.add_column("Country", style="cyan")
    table.add_column("Value", justify="right")
    table.add_column("Unit", style="dim")
    unit = next((r["rawUnit"] for r in _resource_meta() if r["key"] == args.key), "")
    for i, c in enumerate(countries[: args.limit], 1):
        table.add_row(str(i), c["name"], fmt(c.get(args.key)), unit)
    console.print(table)


def _resource_meta() -> list[dict]:
    # mirrors src/game/formulas.js (kept in sync manually)
    return [
        {"key": "oil", "rawUnit": "thousand bbl/day"},
        {"key": "gas", "rawUnit": "bcm/year"},
        {"key": "cereal", "rawUnit": "million t/year"},
        {"key": "livestock", "rawUnit": "million t meat"},
        {"key": "fisheries", "rawUnit": "million t"},
        {"key": "water", "rawUnit": "km³/year"},
        {"key": "steel", "rawUnit": "million t/year"},
        {"key": "minerals", "rawUnit": "iron+coal+ore Mt"},
        {"key": "pop", "rawUnit": "millions"},
        {"key": "gdp", "rawUnit": "billion USD"},
    ]


def cmd_military(args) -> None:
    countries = load_countries()
    countries.sort(key=lambda c: -mil_index(c))
    table = Table(title="Military powers (real inventory)", box=box.SIMPLE_HEAVY)
    table.add_column("#", style="dim")
    table.add_column("Country", style="cyan")
    table.add_column("Personnel k", justify="right")
    table.add_column("Tanks", justify="right")
    table.add_column("Aircraft", justify="right")
    table.add_column("Ships", justify="right")
    table.add_column("Index", justify="right", style="yellow")
    for i, c in enumerate(countries[: args.limit], 1):
        table.add_row(
            str(i),
            c["name"],
            fmt(c.get("personnel")),
            fmt(c.get("tanks")),
            fmt(c.get("aircraft")),
            fmt(c.get("naval")),
            fmt(round(mil_index(c))),
        )
    console.print(table)


def cmd_wars(_args) -> None:
    table = Table(
        title="Combat model validated against real wars",
        box=box.SIMPLE_HEAVY,
        caption="model: attrition scale 0.06 · break at 40% · 1 round = 4 game-days",
    )
    table.add_column("War", style="cyan")
    table.add_column("Year", justify="right")
    table.add_column("Real", justify="right")
    table.add_column("Predicted", justify="right")
    table.add_column("Ratio", justify="right")
    for name, year, real, pred in WARS:
        ratio = pred / real
        verdict = "[green]PASS[/green]" if 0.4 <= ratio <= 2.5 else "[red]FAIL[/red]"
        table.add_row(name, str(year), f"{real} d", f"{pred} d", f"{ratio:.2f}× {verdict}")
    console.print(table)
    console.print("[dim]re-run locally: npm run test:wars[/dim]")


def cmd_open(_args) -> None:
    console.print(f"[cyan]→[/cyan] Opening [bold]{DEFAULT_WEB}[/bold] …")
    try:
        s = requests.get(f"{api_base()}/api/status", timeout=3)
        if not s.ok:
            raise RuntimeError
    except Exception:
        console.print("[yellow]![yellow] Data API offline — the game will use the offline snapshot.")
        console.print("   Start everything with: [bold]npm run dev:all[/bold]")
    webbrowser.open(DEFAULT_WEB)


def cmd_serve(_args) -> None:
    console.print("[cyan]→[/cyan] Starting the HEGEMON data API (Ctrl+C to stop)…")
    try:
        subprocess.run(["npm", "run", "server"], check=False)
    except FileNotFoundError:
        console.print("[red]✗[/red] npm not found — is Node.js installed?")


# ---------------------------------------------------------------- parser
class BannerParser(argparse.ArgumentParser):
    def print_help(self, *args, **kwargs) -> None:
        banner()
        super().print_help(*args, **kwargs)


def build_parser() -> argparse.ArgumentParser:
    p = BannerParser(
        prog="hegemon",
        description="Console client for HEGEMON — real-time world strategy on real data.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "examples:\n"
            "  hegemon status\n"
            "  hegemon countries --region 'Europe' --sort gdp --limit 15\n"
            "  hegemon dossier 'United States of America'\n"
            "  hegemon dossier china\n"
            "  hegemon resources oil --top 8\n"
            "  hegemon military --top 10\n"
            "  hegemon wars\n"
            "  hegemon sync\n"
            "  hegemon open\n"
        ),
    )
    p.add_argument("--version", action="version", version="hegemon-cli 1.0.0")
    sub = p.add_subparsers(dest="command", metavar="COMMAND")

    sub.add_parser("status", help="data API / store health").set_defaults(func=cmd_status)
    sub.add_parser("sync", help="pull fresh figures from the World Bank now").set_defaults(func=cmd_sync)
    sub.add_parser("open", help="open the game in your browser").set_defaults(func=cmd_open)
    sub.add_parser("serve", help="start the data API in the foreground").set_defaults(func=cmd_serve)
    sub.add_parser("wars", help="show the historical war-validation table").set_defaults(func=cmd_wars)

    c = sub.add_parser("countries", help="list nations with key figures")
    c.add_argument("--region", help="filter by region (Europe, Africa, …)")
    c.add_argument("--search", help="substring filter on the name")
    c.add_argument("--sort", default="name", choices=["name", "pop", "gdp", "oil", "cereal", "personnel"])
    c.add_argument("--limit", "--top", dest="limit", type=int, default=30)
    c.set_defaults(func=cmd_countries)

    d = sub.add_parser("dossier", help="full intelligence dossier for one nation")
    d.add_argument("country", help="country name (fuzzy match ok)")
    d.set_defaults(func=cmd_dossier)

    r = sub.add_parser("resources", help="ranking of a resource")
    r.add_argument("key", help=f"one of: {', '.join(RES_ORDER)}")
    r.add_argument("--limit", "--top", dest="limit", type=int, default=10)
    r.set_defaults(func=cmd_resources)

    m = sub.add_parser("military", help="military ranking from real inventories")
    m.add_argument("--limit", "--top", dest="limit", type=int, default=10)
    m.set_defaults(func=cmd_military)

    return p


def main(argv: list[str] | None = None) -> None:
    parser = build_parser()
    args = parser.parse_args(argv)
    if not getattr(args, "func", None):
        # bare invocation: banner + help (the "chulo" entry point)
        banner()
        parser.print_help()
        return
    banner()
    args.func(args)


if __name__ == "__main__":
    main()
