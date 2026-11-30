"""Train, evaluate and save the transaction categorizer."""

import numpy as np
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import GroupKFold, StratifiedKFold

from app.config import get_settings
from app.transactions.categorizer import TransactionCategorizer, build_pipeline
from app.transactions.corpus import build_corpus

SEED = 42
EXAMPLES_PER_MERCHANT = 20
FOLDS = 5


def _cross_validate(
    labels: np.ndarray, categories: np.ndarray, splits: list
) -> tuple[float, float]:
    accuracies, macro_f1 = [], []
    for train, test in splits:
        pipeline = build_pipeline(SEED).fit(list(labels[train]), categories[train])
        predicted = pipeline.predict(list(labels[test]))
        accuracies.append(accuracy_score(categories[test], predicted))
        macro_f1.append(f1_score(categories[test], predicted, average="macro"))
    return float(np.mean(accuracies)), float(np.mean(macro_f1))


def main() -> None:
    labels, categories, groups = build_corpus(EXAMPLES_PER_MERCHANT, SEED)
    x, y, g = np.array(labels, dtype=object), np.array(categories), np.array(groups)
    print(f"Categorizer corpus: {len(labels)} labelled statement lines, {len(set(groups))} sources")

    # New spellings of known merchants (other cities, dates, references, prefixes).
    known = StratifiedKFold(n_splits=FOLDS, shuffle=True, random_state=SEED).split(x, y)
    accuracy, f1 = _cross_validate(x, y, list(known))
    print(f"Known merchants, new labels:  accuracy {accuracy:.1%}, macro-F1 {f1:.1%}")

    # Merchants never seen in training: only generic words can help (the hard case).
    unseen = GroupKFold(n_splits=FOLDS).split(x, y, g)
    accuracy, f1 = _cross_validate(x, y, list(unseen))
    print(f"Unseen merchants:             accuracy {accuracy:.1%}, macro-F1 {f1:.1%}")

    model = TransactionCategorizer.train(labels, categories, seed=SEED)
    model.save(get_settings().models_dir)
    print(f"Saved {model.metadata['name']} (version {model.metadata['version']})")


if __name__ == "__main__":
    main()
