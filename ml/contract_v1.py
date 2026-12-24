"""DRAFT normalized synthetic inputs only. No raw survey header binding."""
from typing import Annotated, Literal, get_args

from pydantic import BaseModel, ConfigDict, Field, model_validator

Challenge = Literal[
    "car-free-commute", "public-transport-day", "plant-based-meal",
    "zero-food-waste", "energy-saver", "device-longevity",
]
Habit = Literal[
    "walking_cycling", "public_transport", "plant_based_meals",
    "food_waste_prevention", "energy_saving", "device_maintenance",
]
HABITS = dict(zip(get_args(Challenge), get_args(Habit), strict=True))
Difficulty = Literal["Easy", "Medium", "Hard"]
Other = Literal["Not possible for me", "Not applicable", "Unable to judge"]
MissingState = Literal["unknown", "skipped", "untouched"]


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)


class Missing(Record):
    state: MissingState
    value: None


class Minutes(Record):
    state: Literal["answered"]
    value: int = Field(ge=0, le=1440, description="Minutes per day")


class Practised(Record):
    state: Literal["answered"]
    value: bool


class Withheld(Record):
    state: Literal["withheld"]
    value: None


class Activities(Record):
    state: Literal["answered"]
    value: list[Habit | Literal["none", "prefer_not_to_answer"]] = Field(
        min_length=1, max_length=6
    )

    @model_validator(mode="after")
    def exclusive(self):
        choices = set(self.value)
        if len(choices) != len(self.value) or (
            len(choices) > 1 and choices & {"none", "prefer_not_to_answer"}
        ):
            raise ValueError("Duplicate or incompatible activities")
        return self


class InferenceRequest(Record):
    """FastAPI JSON body and sole training input projection."""
    version: Literal["gquest.difficulty.v1-draft"]
    challenge_id: Challenge
    available_minutes_day: Annotated[Minutes | Missing, Field(discriminator="state")]
    corresponding_habit: Annotated[
        Practised | Withheld | Missing, Field(discriminator="state")
    ]


def from_v2(challenge_id: Challenge, minutes: Minutes | Missing,
            habits: Activities | Missing) -> InferenceRequest:
    if isinstance(habits, Missing):
        indicator = habits
    elif "prefer_not_to_answer" in habits.value:
        indicator = Withheld(state="withheld", value=None)
    else:
        indicator = Practised(state="answered", value=HABITS[challenge_id] in habits.value)
    return InferenceRequest(
        version="gquest.difficulty.v1-draft", challenge_id=challenge_id,
        available_minutes_day=minutes, corresponding_habit=indicator,
    )


class Rating(Record):
    state: Literal["answered"]
    value: Difficulty | Other


class TrainingRow(Record):
    participant_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    features: InferenceRequest
    perceived_difficulty: Annotated[Rating | Missing, Field(discriminator="state")]

    @property
    def rating(self):
        return self.perceived_difficulty

    def supervised_pair(self) -> tuple[InferenceRequest, Difficulty] | None:
        label = self.perceived_difficulty.value
        if label in get_args(Difficulty):
            return self.features, label
        return None
