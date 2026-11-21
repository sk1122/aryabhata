"""Read-only data access for analysis scripts.

Scripts pull markets, prices, books, history and the trader's own record through
this package instead of calling venue APIs by hand. Every call will take an
`as_of` time for backtests. There are no order or wallet functions, by design.
"""

__all__: list[str] = []
