"""Train every model of the AI engine: `python -m app.train`."""

from app.login.train import main as train_login_model
from app.transactions.train_categorizer import main as train_categorizer


def main() -> None:
    train_login_model()
    print()
    train_categorizer()


if __name__ == "__main__":
    main()
