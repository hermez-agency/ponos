"""The commands of `ponos`, one module per domain.

`ponos.__main__` keeps the parser and the entry point, and imports each command
from here: a new command goes to the module of its domain, not back there. None
of them imports `__main__`, which `python -m ponos` would then load twice.
"""
