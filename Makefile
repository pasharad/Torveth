.PHONY: up sdk-up down status logs doctor reset
up sdk-up down status logs doctor reset:
	@python3 scripts/local.py $@

.PHONY: enroll
enroll:
	@python3 scripts/local.py enroll
