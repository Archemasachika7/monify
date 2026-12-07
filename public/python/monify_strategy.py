"""Run: python monify_strategy.py CANDLES.csv signals.csv"""

import argparse
import csv
from statistics import mean


def generate_signals(candles):
    """One example experiment. Replace this function with your own rules."""
    closes = [float(candle["close"]) for candle in candles]
    previous_above = None
    # Skip the final candle because KellyOS fills at the following candle's open.
    for index in range(19, len(candles) - 1):
        above = mean(closes[index - 4:index + 1]) > mean(closes[index - 19:index + 1])
        if previous_above is False and above:
            yield candles[index]["time"], "BUY", 1
        elif previous_above is True and not above:
            yield candles[index]["time"], "SELL", 1
        previous_above = above


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candles")
    parser.add_argument("signals")
    args = parser.parse_args()
    with open(args.candles, encoding="utf-8-sig", newline="") as source:
        candles = list(csv.DictReader(source))
    with open(args.signals, "w", encoding="utf-8", newline="") as target:
        writer = csv.writer(target)
        writer.writerow(["time", "side", "quantity"])
        writer.writerows(generate_signals(candles))
