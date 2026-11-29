from __future__ import annotations

from qbrixcore.param.state import BaseParamState
from qbrixcore.policy import BasePolicy
from qbrixstore.redis.client import Learning


def _build_policy_map() -> dict[str, type[BasePolicy]]:
    registry = {}

    def collect(cls):
        for subclass in cls.__subclasses__():
            if hasattr(subclass, "name") and subclass.name:
                registry[subclass.name] = subclass
            collect(subclass)

    collect(BasePolicy)
    return registry


POLICY_MAP = _build_policy_map()


def learned_state(
    policy_cls: type[BasePolicy], record: dict, current: Learning
) -> BaseParamState:
    """the state the record's policy has learned so far, or its first one."""
    if current.params is None:
        return policy_cls.build_state(
            num_arms=len(record["pool"]["arms"]),
            **record.get("policy_params", {}),
        )
    return policy_cls.param_state_cls.model_validate(current.params)
