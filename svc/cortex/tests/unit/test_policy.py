from qbrixcore.policy import POLICIES
from cortexsvc.policy import POLICY_MAP
from cortexsvc.policy import _build_policy_map


class TestPolicyMapBuilding:
    """test policy registry construction."""

    def test_policy_map_covers_all_known_policies(self):
        # guards against importing only qbrixcore.policy.base instead of the
        # package, which leaves POLICY_MAP empty
        expected = {cls.name for cls in POLICIES if cls.name}
        assert expected == set(POLICY_MAP.keys())

    def test_build_policy_map_returns_dict(self):
        policy_map = _build_policy_map()

        assert isinstance(policy_map, dict)
        assert len(policy_map) > 0

    def test_policy_map_contains_beta_ts(self):
        assert "BetaTSPolicy" in POLICY_MAP
        assert POLICY_MAP["BetaTSPolicy"].name == "BetaTSPolicy"

    def test_policy_map_contains_ucb1_tuned(self):
        assert "UCB1TunedPolicy" in POLICY_MAP
        assert POLICY_MAP["UCB1TunedPolicy"].name == "UCB1TunedPolicy"
