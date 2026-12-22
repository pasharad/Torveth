.PHONY: up sdk-up down status logs
up sdk-up down status logs:
	@python3 scripts/local.py $@

.PHONY: enroll
enroll:
	@python3 scripts/local.py enroll
