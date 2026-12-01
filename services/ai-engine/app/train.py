"""Train every model of the AI engine: `python -m app.train`."""

from app.login.train import main as train_login_model
from app.transactions.train_categorizer import main as train_categorizer
from app.transactions.train_spending import main as train_spending_model


def main() -> None:
    train_login_model()
    print()
    train_categorizer()
    print()
    train_spending_model()


if __name__ == "__main__":
    main()
