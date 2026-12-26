# Customer Churn Prediction

[![CI](https://github.com/umer-78/customer-churn-prediction/actions/workflows/ci.yml/badge.svg)](https://github.com/umer-78/customer-churn-prediction/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/python-3.11%2B-blue)
![License](https://img.shields.io/badge/license-MIT-green)

"Churn" is a customer leaving. This project takes a phone and internet company's customer list, works out
who is likely to leave in the next month, says why, and shows which of them are worth a call. It covers
the whole job: the data, the features, four models judged on the same customers, a command line, and a page
where the trained models run in your browser.

For example, someone five months in, on a month-to-month contract at $85 a month, who has called support
three times, gets a 96% chance of leaving. The model expects a two-year contract to bring that down to 81%.

**Try it: https://umer-78.github.io/customer-churn-prediction/**

[![The live demo: 1,400 customers lined up by risk, with the ones who left in orange](.github/preview.jpg)](https://umer-78.github.io/customer-churn-prediction/)

On the page you can:

- set up a customer, see their chance of leaving and what drives it, and try seven ways to keep them
- work through 1,400 customers the models never saw, riskiest first, with a reason and a next step for each
- decide who to call: set what a call costs and what a customer is worth, and see where to stop
- check whether a model that says 70% is right 70% of the time
- score your own file, or train the model again on it, without the file leaving your browser

**The customers are generated, not real.** The numbers below show that the method works. They say nothing about
your customers until you train it on your own data.

## Results

Trained on 5,600 customers and tested on the other 1,400, of whom 38.9% left:

```text
model                  accuracy precision  recall     f1 roc_auc  pr_auc  brier cv_auc
--------------------------------------------------------------------------------------
baseline (always stay)    0.611     0.000   0.000  0.000   0.500   0.389  0.389  0.500
logistic regression       0.687     0.583   0.688  0.631   0.773   0.690  0.195  0.790
random forest             0.689     0.588   0.666  0.625   0.753   0.664  0.198  0.771
gradient boosting         0.714     0.653   0.569  0.608   0.769   0.680  0.188  0.781

best by PR-AUC: logistic regression
```

What the columns mean here:

- **accuracy** is misleading. Saying "nobody leaves" scores 61% and finds no one.
- **precision** is how many of the flagged customers really left, and **recall** how many leavers were flagged.
- **roc_auc** is how often a leaver is ranked above someone who stayed. A coin toss gets 0.5. **cv_auc** is the
  same over five different splits of all 7,000 customers.
- **pr_auc** sums up precision and recall over every cut-off. It decides the winner, because the leavers are who we're looking for.
- **brier** says how far the percentages are from what happened. Lower is better.

Logistic regression, the simplest of the three, ranks best, and there's almost nothing left to gain. The data comes
from a known formula plus chance, so the best possible score can be worked out: with the formula itself, `roc_auc` is
0.776 on these 1,400 customers and 0.792 on all 7,000. A model that claims 0.99 here has seen the answers.

![ROC and precision-recall curves of the four models](reports/curves.png)

## Decisions

- **Rank with one model, quote with another.** The logistic model is told to treat leavers and stayers as equally
  common, so it finds more leavers, but its percentages run high: of the customers it puts near 65%, 46% left. Gradient
  boosting misses more leavers, and its percentages are close to the truth. The page shows both.
- **0.5 isn't special.** The right cut-off depends on money. If a call costs $25, a kept customer is worth $200 and
  offers work 30% of the time, it pays to call the riskiest 451 of 1,400. That reaches 307 of the 545 leavers.
  Calling everyone loses $2,300.
- **"None" is an answer.** `internet_service` can be the word `None`, for no internet. pandas reads that word as a missing
  value, and an earlier version of this project filled those 1,381 customers in as fibre optic, the group most
  likely to leave. `read_customers` now keeps the word, and a test makes sure of it.
- **Two columns are worked out, not given:** spend per month as a customer, and how long they've been one in five steps.
  An earlier version also had calls per year, which was only the call count doubled. It added nothing and split the
  weight of support calls in two, so it hid how much they matter. It's gone, and the scores stayed the same.

## Run it

```bash
git clone https://github.com/umer-78/customer-churn-prediction.git
cd customer-churn-prediction
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"

churn summary                       # what the data looks like
churn train --cv 5 --charts reports # compare models, save the best
churn predict data/customers.csv --top 10
```

`churn predict` puts each customer in a low, medium or high band, so a team can work the list without reading percentages:

```bash
churn predict data/customers.csv -o scored.csv --top 5
```

```text
5 highest-risk customers:
customer_id  churn_probability risk  predicted_churn
    C000700             0.9867 high                1
    C006610             0.9744 high                1
    C002437             0.9728 high                1
    C000651             0.9723 high                1
    C003773             0.9718 high                1

3,179 of 7,000 flagged at threshold 0.5
```

To use your own customers, save them with the same columns as [`data/customers.csv`](data/customers.csv), then run
`churn train -d yours.csv` and `churn predict yours.csv`.

## What drives leaving in this data

- **Contract:** 50.1% of month-to-month customers leave, against 19.1% on two years. It moves the score most.
- **The bill, support calls and the kind of internet** come next, in that order of weight for the 1,400 test customers.
- **Time as a customer:** 49.8% leave in the first six months, and 15.2% after four years.

## Where things are

| What | Where |
|---|---|
| The made-up customers and the formula behind them | [`src/churn/data.py`](src/churn/data.py), [`data/customers.csv`](data/customers.csv) |
| Worked-out columns, gaps and categories | [`src/churn/features.py`](src/churn/features.py) |
| Training, comparing and scoring | [`src/churn/model.py`](src/churn/model.py) |
| Charts and the command line | [`src/churn/plots.py`](src/churn/plots.py), [`src/churn/cli.py`](src/churn/cli.py) |
| The trained models in JavaScript | [`docs/churn.js`](docs/churn.js), fed by [`tools/export_demo.py`](tools/export_demo.py) |
| The page, one file for each section | [`docs/app/`](docs/app) |
| What the model may and may not be used for | [`MODEL_CARD.md`](MODEL_CARD.md) |

## Tests

```bash
ruff check . && mypy               # style and types
pytest -q --cov                    # the package, 99% of its lines
node --test tests/web/*.test.mjs   # the page, needs Node 22 or newer
```

The Python tests check that the data follows its formula, that gaps and unseen categories are handled, the scores against
sums done by hand, that every model beats the baseline, and the command line from start to finish. The JavaScript
tests check that the browser gives the same probability as Python, to nine decimals, for 70 of the test customers and the same scores over all
1,400, and that training there ends where scikit-learn's does. All of it runs on every change.

## Limits

- Generated customers are tidier than real ones. There are no seasons, no competitors and no price changes.
- The models learned who leaves, not what makes people stay. "Two-year contract" lowers the prediction, but moving
  someone onto one may not keep them. Test an offer before trusting the order.
- Nobody has checked the models for fairness, and `senior_citizen` is one of the columns. Look at that before using
  anything like this to decide who gets a discount.
- The page trains only the logistic model on your file. The forest's answers on the page are saved ones, because the
  model itself is too large to send.

## License

[MIT](LICENSE). The page's fonts keep their own licences, in [`docs/fonts/LICENSE.txt`](docs/fonts/LICENSE.txt).
