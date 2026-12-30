<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Amble application workspace

This npm workspace holds the Amble desktop, mobile and web clients, the host daemon, the
command-line client and the packages they share. Run npm commands here.

- [Project overview](../README.md)
- [Setup, commands, ports and contribution rules](../CONTRIBUTING.md)
- [Development notes](docs/development.md) and [testing](docs/testing.md)

## Workspaces

| Path                                       | Responsibility                                 |
| ------------------------------------------ | ---------------------------------------------- |
| `packages/app`                             | Mobile and web client, desktop window          |
| `packages/desktop`                         | Desktop shell                                  |
| `packages/server`                          | Host daemon, projects, workspaces and agents   |
| `packages/cli`                             | Command-line client                            |
| `packages/{protocol,client,relay,plugin}`  | Shared contracts, client and encrypted channel |
| `extensions`, `plugins`, `plugin-examples` | Extensions, built-in plugins and examples      |
| `skills`                                   | Bundled agent skills                           |

Some package names, environment variables, configuration file names and command aliases keep
earlier names so that existing installations and plugins keep working. They grant no trademark
rights.

## Licence

Amble's own code is source available under
[PolyForm Shield 1.0.0](../LICENSE). [LICENSE](LICENSE) in this folder carries the Apache-2.0 licence
and copyright notice for the software this workspace is derived from, which keeps those terms. The
repository [NOTICE](../NOTICE) says which parts are under which licence. Third-party components keep
their own licences. Changed files are listed in [MODIFICATIONS.md](MODIFICATIONS.md).
