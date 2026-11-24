# Kairos

> _Kairos_ (καιρός): Greek for "the right moment".
> A context-aware personal finance assistant that acts at the right moment:
> it speaks only when the context calls for it, and adds security only when the risk calls for it.

🚧 Work in progress.

## Planned architecture

- `apps/web`: Angular 22 client
- `apps/api`: Express 5 API + Context Engine + adaptation engines
- `apps/mock-bank`: simulated open-banking API
- `packages/shared`: shared TypeScript contracts (Context model)
- `services/ai-engine`: FastAPI + scikit-learn (Isolation Forest, categorization)

## Documentation

- [Architecture Decision Records](docs/adr/README.md): why the project is built the way it is.

## License

MIT
