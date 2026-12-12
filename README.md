# ![ENTS-Backend](.github/assets/img/ents_backend_logo.svg)

![Build](https://github.com/jlab-sensing/ENTS-backend/actions/workflows/deploy.yml/badge.svg?branch=main)
![Test](https://github.com/jlab-sensing/ENTS-backend/actions/workflows/test.yml/badge.svg?branch=main)
[![codecov](https://codecov.io/github/jlab-sensing/ENTS-backend/graph/badge.svg?token=L4PKSR61XU)](https://codecov.io/github/jlab-sensing/ENTS-backend)

Environmental Networked Sensing (ENTS) backend is part of the ENTS hardware and software ecosystem for outdoor sensor networks. It's an open source data ingestion and visualization service that parses data from the hardware nodes and presents it in an easy-to-use web interface. Users can dynamically generate interactive plots, live monitor their sensors, or download data for offline processing. Our live version, DirtViz, is available at [https://dirtviz.jlab.ucsc.edu/](https://dirtviz.jlab.ucsc.edu/).

## Dependencies

| Dependency |
| ---------- |
| Python     |
| Node       |
| Docker     |


![Example screenshot of ENTS backend](.github/assets/img/dashboard.png)

## Getting Started

```bash
cp .env.example .env
docker compose up --build -d
```

### Run without cloning the repository

Published container images can be run without a copy of the source code. The
following downloads a compose file and a `.env` into a `dirtviz` directory:

```bash
curl -fsSL https://raw.githubusercontent.com/jlab-sensing/ENTS-backend/main/scripts/install.sh | sh
cd dirtviz
docker compose up -d
```

The site is then available at http://localhost:3000. Review the generated `.env`
before exposing the site publicly, since the secrets in it are only examples.
To pin a release instead of `latest`, set `ENTS_VERSION` to the version without
the leading `v` (release `v1.2.3` is published as `1.2.3`), for example
`ENTS_VERSION=1.2.3 docker compose up -d`. Use
`docker compose --profile pgadmin up -d` to also start pgAdmin, which is only
reachable from the local machine at http://localhost:8888. The database is not
published to the host. If you use a different env file, run
`ENV_FILE=custom.env docker compose --env-file custom.env up -d`.

The same files can be downloaded manually:

```bash
curl -fsSL -o docker-compose.yml https://raw.githubusercontent.com/jlab-sensing/ENTS-backend/main/docker-compose.release.yml
curl -fsSL -o .env https://raw.githubusercontent.com/jlab-sensing/ENTS-backend/main/.env.example
```

For developers see [docs/development.md](./docs/development.md) for how to get started and [CONTRIBUTING.md](CONTRIBUTING.md) for PR requirements.

## Support

For bugs refer to [bug_template.md](.github/ISSUE_TEMPLATE/bug_template). For other issues, create an new issue in this repository.

For documentation on the backend, refer to [backend readme](backend/README.md).

For interactive REST API documentation (Swagger UI), see [docs/index.html](./docs/index.html) or view the OpenAPI specification in [docs/openapi.yaml](./docs/openapi.yaml).

## Contributing

To start contributing to the ENTS backend, please read [CONTRIBUTING.md](CONTRIBUTING.md)

Here's a list of [good first issues](https://github.com/jlab-sensing/DirtViz/labels/good%20first%20issue) to get yourself familiar with the ENTS backend. Comment in the issue to pick it up, and feel free to ask any questions!

To keep in communication, we use [Zulip](https://ents.zulipchat.com/)! Feel free to join and ask questions.

## FAQ

### How do I import my own TEROS and Rocketlogger data previously collected?

There exists csv importers that can be used to populate the database. Python utilities currently exist to import RocketLogger and TEROS data. These are available as modules under the backend folder. More information on used can be found by running the modules with the `--help` flag.

```bash
python -m backend.api.database.utils.import_cell_data
```

## Maintainers

- Alec Levy [aleclevy](https://github.com/aleclevy)

## Contributors

- Aaron Wu [aaron-wu1](https://github.com/aaron-wu1)
- John Madden [jmadden173](https://github.com/jmadden173)
