"""The web console: the board, the command line and the workspace chat, in one page."""

from .server import serve, token, token_out_of_reach

__all__ = ["serve", "token", "token_out_of_reach"]
