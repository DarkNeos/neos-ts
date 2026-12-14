-- Activate a trap on the turn it was set, with a Lua field target in play.
local setup=Effect.GlobalEffect()
setup:SetType(0x802) -- FIELD | CONTINUOUS
setup:SetCode(1040) -- EVENT_ADJUST
setup:SetOperation(function(effect)
  effect:Reset()
  local monster=Duel.CreateToken(0,89631139)
  Duel.MoveToField(monster,0,0,4,1,true,1)
  local boost=Effect.CreateEffect(monster)
  boost:SetType(2) -- FIELD
  boost:SetCode(100) -- UPDATE_ATTACK
  boost:SetRange(4)
  boost:SetTargetRange(4,0)
  boost:SetTarget(function(e,c) return c==monster end)
  boost:SetValue(600)
  monster:RegisterEffect(boost)

  local trap=Duel.CreateToken(0,90000163)
  local activate=Effect.CreateEffect(trap)
  activate:SetType(0x10) -- ACTIVATE
  activate:SetCode(1002) -- EVENT_FREE_CHAIN
  trap:RegisterEffect(activate)
  local permission=Effect.CreateEffect(trap)
  permission:SetDescription(12345) -- emits HINT_OPSELECTED
  permission:SetType(1) -- SINGLE
  permission:SetCode(16) -- TRAP_ACT_IN_SET_TURN
  permission:SetProperty(0x40500) -- SET_AVAILABLE | CANNOT_DISABLE | UNCOPYABLE
  permission:SetCost(function(e,tp,eg,ep,ev,re,r,rp,chk,trigger)
    if chk==0 then return true end
    if trigger~=activate then error("Lost activation argument") end
    Duel.PayLPCost(tp,500)
  end)
  trap:RegisterEffect(permission)
  Duel.MoveToField(trap,0,0,8,8,false,1)
  trap:SetStatus(0x10,true) -- STATUS_SET_TURN
end)
Duel.RegisterEffect(setup,0)
