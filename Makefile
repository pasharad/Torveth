.PHONY: up down status logs
up down status logs:
	@python3 scripts/local.py $@
