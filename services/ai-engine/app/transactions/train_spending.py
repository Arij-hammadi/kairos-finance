"""Train, evaluate and save the spending anomaly model."""

import numpy as np
from sklearn.metrics import roc_auc_score

from app.config import get_settings
from app.transactions.anomaly import ANOMALY_THRESHOLD, SpendingAnomalyModel
from app.transactions.spending_synthetic import ATTACK_SCENARIOS, attack_matrix, normal_matrix

TRAIN_SEED = 42
TEST_SEED = 7
ATTACK_SEED = 99
TRAIN_CUSTOMERS = 60
TEST_CUSTOMERS = 25
ATTACKS_PER_SCENARIO = 100


def main() -> None:
    normal = normal_matrix(TRAIN_CUSTOMERS, TRAIN_SEED)
    model = SpendingAnomalyModel.train(normal, seed=TRAIN_SEED)

    test_normal = normal_matrix(TEST_CUSTOMERS, TEST_SEED)
    normal_scores = model.anomaly_scores(test_normal)
    attacks, labels = attack_matrix(ATTACKS_PER_SCENARIO, ATTACK_SEED)
    attack_scores = model.anomaly_scores(attacks)
    label_array = np.array(labels)

    print(f"Trained on {normal.shape[0]} normal debits from {TRAIN_CUSTOMERS} customers")
    false_positive_rate = float(np.mean(normal_scores >= ANOMALY_THRESHOLD))
    print(f"False positive rate (normal debits flagged): {false_positive_rate:.2%}")
    for scenario in ATTACK_SCENARIOS:
        detected = float(np.mean(attack_scores[label_array == scenario] >= ANOMALY_THRESHOLD))
        print(f"Detection rate  {scenario:<24} {detected:.1%}")
    # ROC-AUC on raw scores: the calibration clips both ends, which would hide the ranking.
    truth = np.concatenate([np.zeros(normal_scores.size), np.ones(attack_scores.size)])
    raw = np.concatenate([model.raw_scores(test_normal), model.raw_scores(attacks)])
    print(f"ROC-AUC: {roc_auc_score(truth, raw):.4f}")

    model.save(get_settings().models_dir)
    print(f"Saved {model.metadata['name']} (version {model.metadata['version']})")


if __name__ == "__main__":
    main()
