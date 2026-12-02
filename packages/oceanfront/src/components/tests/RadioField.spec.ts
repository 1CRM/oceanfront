import { mount } from '@vue/test-utils'
import { OfRadioField } from '../../fields/Radio'

const items = [
  { value: 'a', text: 'Alpha' },
  { value: 'b', text: 'Beta' }
]

describe('OfRadioField', () => {
  it.each([{ mode: 'fixed' as const }, { fixed: true }])(
    'renders the selected item text instead of radios (%o)',
    (modeProps) => {
      const wrapper = mount(OfRadioField, {
        props: { items, modelValue: 'b', ...modeProps }
      })

      expect(wrapper.get('.of-field-fixed-content').text()).toBe('Beta')
      expect(wrapper.find('.radio-group').exists()).toBe(false)
    }
  )

  it.each(['readonly', 'locked', 'static'] as const)(
    'sets aria-readonly on the radiogroup, not on radios, when %s',
    (mode) => {
      const wrapper = mount(OfRadioField, {
        props: { items, modelValue: 'b', mode }
      })

      expect(wrapper.get('[role=radiogroup]').attributes('aria-readonly')).toBe(
        'true'
      )
      for (const input of wrapper.findAll('input[type=radio]'))
        expect(input.attributes('aria-readonly')).toBeUndefined()
    }
  )

  it('omits aria-readonly when editable', () => {
    const wrapper = mount(OfRadioField, {
      props: { items, modelValue: 'b' }
    })

    expect(
      wrapper.get('[role=radiogroup]').attributes('aria-readonly')
    ).toBeUndefined()
  })

  it('renders radios when editable', () => {
    const wrapper = mount(OfRadioField, {
      props: { items, modelValue: 'b' }
    })

    expect(wrapper.find('.radio-group').exists()).toBe(true)
    expect(wrapper.find('.of-field-fixed-content').exists()).toBe(false)
  })
})
