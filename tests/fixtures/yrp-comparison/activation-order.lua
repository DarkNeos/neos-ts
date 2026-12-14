-- Two synthetic actions in the same graveyard. Only the second pays LP.
function aux.bpcon() return Duel.IsAbleToEnterBP() end
function c57312333.atkcost() return true end
function c57312333.initial_effect(card)
	local e2=Effect.CreateEffect(card)
	e2:SetType(0x40) -- IGNITION
	e2:SetRange(16) -- GRAVE
	e2:SetDescription(1)
	e2:SetCondition(aux.bpcon)
	e2:SetCost(c57312333.atkcost)
	card:RegisterEffect(e2)

	local nextEffect=Effect.CreateEffect(card)
	nextEffect:SetType(0x40)
	nextEffect:SetRange(16)
	nextEffect:SetDescription(2)
	nextEffect:SetCost(function(e,tp,eg,ep,ev,re,r,rp,chk)
		if chk==0 then return true end
		Duel.GetFieldGroup(tp,1,0):Select(tp,1,1,nil)
		Duel.PayLPCost(tp,500)
	end)
	card:RegisterEffect(nextEffect)

	local setup=Effect.GlobalEffect()
	setup:SetType(0x802)
	setup:SetCode(1040) -- EVENT_ADJUST
	setup:SetOperation(function(effect)
		effect:Reset()
		Duel.SendtoGrave(card,0x40)
	end)
	Duel.RegisterEffect(setup,0)
end
