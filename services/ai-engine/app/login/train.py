"""Train, evaluate and save the login anomaly model: `python -m app.login.train`."""

import numpy as np
from sklearn.metrics import roc_auc_score

from app.config import get_settings
from app.login.model import ANOMALY_THRESHOLD, LoginAnomalyModel
from app.login.synthetic import ATTACK_SCENARIOS, generate_attacks, generate_normal

TRAIN_SEED = 42
TEST_SEED = 7
ATTACK_SEED = 99
TRAIN_SIZE = 5000
TEST_SIZE = 2000
ATTACKS_PER_SCENARIO = 250


def main() -> None:
    settings = get_settings()
    model = LoginAnomalyModel.train(generate_normal(TRAIN_SIZE, TRAIN_SEED), seed=TRAIN_SEED)

    # Evaluation on data the model never saw: fresh normal logins and labelled attacks.
    normal_scores = model.anomaly_scores(generate_normal(TEST_SIZE, TEST_SEED))
    attacks, labels = generate_attacks(ATTACKS_PER_SCENARIO, ATTACK_SEED)
    attack_scores = model.anomaly_scores(attacks)
    label_array = np.array(labels)

    print(f"Trained on {TRAIN_SIZE} normal logins (seed {TRAIN_SEED})")
    false_positive_rate = float(np.mean(normal_scores >= ANOMALY_THRESHOLD))
    print(f"False positive rate (normal logins flagged): {false_positive_rate:.2%}")
    for scenario in ATTACK_SCENARIOS:
        detected = float(np.mean(attack_scores[label_array == scenario] >= ANOMALY_THRESHOLD))
        print(f"Detection rate  {scenario:<22} {detected:.1%}")
    truth = np.concatenate([np.zeros(normal_scores.size), np.ones(attack_scores.size)])
    auc = roc_auc_score(truth, np.concatenate([normal_scores, attack_scores]))
    print(f"ROC-AUC: {auc:.4f}")

    model.save(settings.models_dir)
    print(f"Saved {model.metadata['name']} (version {model.metadata['version']})")


if __name__ == "__main__":
    main()
